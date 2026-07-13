# MOWS Authorization Review — Security & Performance (filez focus)

Date: 2026-07-13
Scope: `mows-auth-core` engine (`utils/mows-auth-core/src`) and its primary consumer filez
(`apis/cloud/filez/server/src`), plus the authz-admin BFF and realtime upstream.
Method: adversarial code review with a second verifier pass; every finding below survived
verification against the actual source. Refuted findings: 0.

---

## 1. Executive summary

The authorization design (Deny > Allow > default-deny, owner/SuperAdmin shortcuts, app-context
scoping via `context_app_ids`, cover-table listing) is sound on paper and the identifier-splicing
SQL surface is safe by construction. But the **implementation diverges from the design in ways that
are exploitable today**, and the optimized listing engine that was built and is trigger-maintained
is not actually wired into the read path.

Single most important issue: **cross-tenant read / privilege escalation on every multi-id check**
(`find_owning_resource` is a stub that mis-attributes every fetched policy to the first requested
resource id). The requested id order is attacker-controlled, the aggregate `access_granted` can be
driven `true`, and real data/mutation endpoints (`files/get`, `tags/update`, …) are affected. This
is a critical, authenticated cross-tenant data-disclosure and privilege-escalation bug.

Close behind is an **authenticated blind SQL injection** in the tags listing path
(`tags/list` search strings spliced into a raw `WHERE` fragment), giving a full-database read oracle.

Severity counts (excluding 2 informational "no-defect" verification notes):

| Severity | Count | Findings |
|----------|-------|----------|
| Critical | 2 | Multi-resource mis-attribution; tag-search SQL injection |
| High     | 5 | Origin-header app spoofing; soft-deleted users never deauthenticated; listing ignores owner-scoped Deny; `users/list` panics; Phase-3 engine dead / O(N) fold in production |
| Medium   | 4 | `nil_uuid` any-app sentinel not honored on check path; `no_origin` sentinel `trusted:true`; BFF forwards dev identity headers; unbounded owned-set fetch |
| Low      | 6 | Per-candidate `is_denied` N+1; large-group cover unused; cover staleness window (uncertain); no name index; unsalted SHA-256 key hashing; user-deletion cleanup parity |
| Info     | 2 | Registry identifier validation sound; keyset cursor bound-safe |

Category split: 8 security (2 critical, 3 high, 2 medium, 1 low), 4 correctness
(1 high, 1 medium, 2 low), 5 performance (1 high, 1 medium, 3 low), 2 informational.

Uncertain: 1 (cover-table staleness window — the mechanism is expiry, not revoke; see §5).

---

## 2. Security findings (ordered by severity)

### 2.1 [CRITICAL] Multi-resource checks mis-attribute every policy to the first requested id → cross-tenant read / privilege escalation

- Confidence: high
- Location: `utils/mows-auth-core/src/check.rs:220-222` (`find_owning_resource`), consumed at
  `check.rs:119` (direct policies) and `check.rs:142` (resource-group policies); store side
  `apis/cloud/filez/server/src/models/access_policies/store.rs:129-145` (`fetch_direct_policies`).

What's wrong: `PolicyView` carries no `resource_id` (`policies/mod.rs:35-52`). To decide which
resource each fetched policy applies to, `check_specific_resources` calls
`find_owning_resource(policy, candidates)`, whose entire body is:

```rust
fn find_owning_resource(_policy: &PolicyView, candidates: &[Uuid]) -> Option<Uuid> {
    candidates.first().copied()
}
```

The `policy` argument is ignored. The filez store fetches policies for the whole requested set with
`resource_id.eq_any(resource_ids)` and returns one flat `Vec`. The engine then buckets **all** of
those policies under `resource_ids[0]`: `direct_policies_map` ends up with a single key (the first
id) holding every policy, and every other requested id gets an **empty** policy list. `evaluate_one`
therefore evaluates the first resource against policies authored for other resources, while indexes
`>= 1` are evaluated with no direct/resource-group policies. The identical defect hits the
resource-group branch (bucketed under `all_group_ids[0]`, `check.rs:142`). Single-id checks are
unaffected (`candidates.len()==1`), which is why most handlers look safe.

Impact: cross-tenant data disclosure **and** privilege escalation. Request order
(`request_body.file_ids`) is fully attacker-controlled, so the attacker picks which id lands at
index 0. The aggregate `access_granted = evaluations.iter().all(|e| e.is_allowed)` (`check.rs:169`)
gates `.verify()`, so real data/mutation endpoints return victims' data.

Exploit: user U owns file M that also carries a direct `Allow(subject=Public, FilezFilesGet)`.
`POST /api/files/get` with `file_ids=[V, M]` where V is a victim file U cannot access.
`fetch_direct_policies([V,M])` returns `[Allow(resource_id=M, Public)]`; `find_owning_resource`
buckets it under `V`; `evaluate_one(V)` sees a Direct Allow → allowed; `evaluate_one(M)` allowed via
owner-grant → `access_granted = true`; `.verify()` passes; `get_files` returns V's bytes. Symmetric
wrong-DENY also occurs: a Deny authored for a resource at index `>= 1` lands on index-0 and is
stripped from its real target.

Remediation: carry `resource_id: Option<Uuid>` on `PolicyView`, populate it from
`access_policies.resource_id`, and group by that exact value; for the resource-group branch group by
the policy's group resource id. Until then, change the store methods to return per-resource-keyed
maps (`HashMap<Uuid, Vec<PolicyView>>`) and **delete `find_owning_resource` entirely**. Add a
regression test: request two resources where only the second has an Allow/Deny and assert the
outcome is attributed to the correct resource regardless of id order.

### 2.2 [CRITICAL] SQL injection via tag search strings spliced into a raw WHERE fragment (`tags/list`)

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/tag_members/mod.rs:448-471` (three sites:
  451-454 `plain_string`, 459-462 `tag_key`, 467-470 `tag_value`); request type
  `http_api/tags/list.rs:79-85` (no field validators).

What's wrong: the three request-controlled search strings are wrapped in `%...%` and interpolated
with `format!` directly into a SQL predicate handed to `diesel::dsl::sql::<Bool>(...)`:

```rust
let search_pattern = format!("%{}%", plain_string.to_lowercase());
query = query.filter(diesel::dsl::sql::<diesel::sql_types::Bool>(&format!(
    "LOWER(tags.key) LIKE '{}' OR LOWER(tags.value) LIKE '{}'",
    search_pattern, search_pattern)));
```

The value is placed inside a single-quoted literal with no escaping, so a `'` terminates the literal
and the remainder is parsed as SQL. `diesel::dsl::sql` emits the string verbatim with no binding.
`.to_lowercase()` is not a sanitizer (Postgres keywords/identifiers are case-insensitive). This is
the only audited path where a request-controlled value reaches SQL as inline text rather than a
bound `$` parameter.

Impact: authenticated blind SQL injection. The `resource_id = ANY(owned_ids)` access scoping only
limits which rows return; scalar subqueries inside the injected predicate can read any table. An
attacker gets a boolean/error-based oracle over the whole filez datastore (external user ids,
`key_access` hashes, `access_policies`, sessions) plus DoS via expensive subqueries.

Exploit: authenticate, own+tag one resource (to pass the early-return at `mod.rs:430`), then
`POST /api/tags/list` with
`{"resource_type":"File","search":{"plain_string":"x' OR (SELECT true FROM users WHERE external_user_id LIKE 'admin%' LIMIT 1) OR '"}}`.
Presence/absence of results is a truth oracle; iterate LIKE prefixes to exfiltrate any column.

Remediation: never build SQL text from these values. Use parameterized diesel expressions —
`schema::tags::key.ilike(pattern)` / `.like(pattern)` (or `lower(tags.key).like(bind)`) with the
`%...%` pattern as a bound parameter. If a raw fragment is unavoidable, use
`diesel::dsl::sql(...).bind::<Text,_>(pattern)` with a `$` placeholder. Add max-length validation and
escape `%`/`_` metacharacters on `ListTagsSearch`. Add a regression test submitting a single-quote
payload and asserting it is treated as a literal.

### 2.3 [HIGH] App identity derived from the client-controlled `origin` header → context_app_ids bypass

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/apps/mod.rs:284-306` (`get_from_headers`),
  `mod.rs:385-422` (`get_from_origin_string`/`get_app_by_origin`); reached from
  `http_api/authentication/middleware.rs:112-120`.

What's wrong: the requesting `MowsApp` (carrying `id` and `trusted`) is a core authz input — the
engine matches every policy with `context_app_ids && [app.id]` and the owner shortcut requires
`app.trusted` (`check.rs:89`). When an introspected token's `client_id` does not resolve to an app
row, and for every anonymous request, the middleware resolves the app **solely from the inbound
`origin` header** (`get_app_by_origin` filters `apps.origins.contains([origin])`). `origin` is not a
credential: any non-browser client sets it freely. `origin: https://<primary_origin>` resolves to
`first_party()` (`trusted: true`); any registered app's origin resolves to that app. The CORS layer
only gates the reflected `Access-Control-Allow-Origin` header, not server-side acceptance, so curl
clients bypass it and still receive the body.

Impact: per-app confinement bypass. (A) Anonymous + forged origin (reachable via curl): Public-cover
resources scoped to `context_app_ids=[SpecificApp]` become readable by any unauthenticated outsider
who forges that app's origin. (B) Valid token whose `client_id` has no apps row (documented
migration window): the user forging `origin: primary_origin` gets `first_party()` `trusted:true`,
enabling the owner-trust shortcut and collapsing per-app confinement of every user/group Allow.
Note: `AUTHENTICATION.md §8` mandates a `403 UnknownApp` for exactly case (B); the code instead
silently falls back to origin resolution, defeating that documented defense.

Remediation: do not derive authz-relevant app identity from the unauthenticated `origin` header.
App identity must come only from the introspected token `client_id` or the k8s-TokenReview-verified
SA token. If an origin path must survive migration: (a) never let it resolve to a `trusted` app,
(b) gate it behind a server-side allowlist bound to the authenticated principal, (c) treat anonymous
requests as a fixed non-trusted sentinel whose id cannot appear in any real policy's
`context_app_ids`. Add regression tests that a forged origin cannot change the resolved app when a
token is present and cannot yield a trusted app when anonymous.

### 2.4 [HIGH] Soft-deleted users are never deauthenticated — `deleted` flag written but read nowhere

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/users/mod.rs:463-576` (`handle_authentication`),
  `users/mod.rs:215-259` (`soft_delete_one`), `key_access/mod.rs:114-145`,
  `http_api/authentication/middleware.rs:123-189`.

What's wrong: `soft_delete_one` only transfers owned groups to the `nobody` sentinel and sets
`users.deleted = TRUE` + `modified_time`. It does not clear `external_user_id`, revoke sessions,
disable `key_access` rows, drop subject-targeted access policies, or remove group memberships. The
`deleted` column is written in exactly one place and read as a guard in **zero** places (verified by
grepping every `deleted` occurrence: only the field def, the soft-delete write, and test fixtures).
All three credential paths ignore it — the Zitadel-token lookup by `(idp_id, external_user_id)`
(`users/mod.rs:484-495`), the key-access path (`key_access/mod.rs:121-138`), and the session path
(`users/mod.rs:519-522`) have no `deleted` filter, nor does the impersonation-target lookup
(`users/mod.rs:554-556`). Because `external_user_id` and memberships are preserved, a deleted user's
still-valid token/session/key re-resolves to the same row with full owner-direct and group-mediated
access.

Impact: account deletion does not deauthorize. A user an admin believes removed keeps reading/writing
all owned resources and exercising group + subject-targeted grants until their IdP token/session/key
expires out-of-band. Defeats offboarding, compromised-account containment, and GDPR erasure.

Exploit: admin `POST /api/users/delete` for U → `deleted=TRUE`, commit. U (or an attacker holding
U's live token/cookie/key) sends `POST /api/files/get` for a file U owns → auth resolves the flagged
row unchanged → owner-direct shortcut grants access exactly as before.

Remediation: treat `deleted = TRUE` as a hard authentication gate — filter every credential lookup
(token, key-access, session, impersonation target) with `.filter(users::deleted.eq(false))` and
reject deleted users with Unauthorized. In the same transaction as `soft_delete_one`, revoke/clear
`key_access` rows and active sessions, drop or revoke `access_policies` where the user is the subject
(mirror `AccessPolicy::delete_all_by_subject`), and remove `user_user_group_members` rows. Add a
regression test that a deleted user's token/key/session yields 401 and owner-direct fetch is denied.

### 2.5 [HIGH] Listing (Phase-1 fold) ignores owner-scoped Deny that `check_access` enforces → over-disclosure

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/access_policies/store.rs:273-441`
  (`list_visible_resource_ids`, steps 1-3); contrast `check.rs:151` (`fetch_owner_scoped_policies`)
  and `check.rs:271-287` (OwnedByOwner Deny precedence).

What's wrong: `check_specific_resources` fetches owner-scoped policies (`resource_scope =
OwnedByOwner/AccessibleByOwner`, `resource_id IS NULL`) and applies OwnedByOwner Deny with precedence
over the owner grant. The listing fold does not: step 2 has no `resource_scope` filter so it loads
owner-scoped rows, but the fold loop drops them because their `resource_id` is NULL
(`if let Some(id) = maybe_id`, `store.rs:342`). The engine fold is a pure `allowed.difference(&denied)`
that never sees owner-scoped Denies. Result: an OwnedByOwner Deny never removes a resource from a
listing but does deny the subsequent per-resource check. (The Phase-3 `is_denied` path is no better:
its SQL filters `resource_id = $2`, matching only Single-scope Denies.)

Impact: a resource the caller is Denied from still appears in the caller's list response, disclosing
its id and the display columns the handler fetches (full `AccessPolicy`/`FileGroup` rows). List and
check disagree in the unsafe direction. Requires the owner to have configured both an Allow and an
OwnedByOwner Deny targeting the same subject.

Exploit: Alice shares R with Bob via a Single Allow **and** an OwnedByOwner Deny (owner=Alice,
subject=Bob). `check_access(R, Bob)` → `DeniedByOwnedByOwnerPolicy`, but the listing loads only the
Single Allow pair; the OwnedByOwner Deny (NULL resource_id) is dropped, so R stays in
`allowed.difference(denied)` and is returned to Bob's list.

Remediation: apply owner-scoped Deny in the listing path with the same precedence as check — fetch
owner-scoped policies in `list_visible_resource_ids` and subtract resources whose owner matches an
OwnedByOwner Deny targeting the subject, or route listing through the same evaluation. Fix the
Phase-3 `is_denied` SQL to also match owner-scoped Denies. Add a regression test asserting listing
and per-resource check agree for an OwnedByOwner Deny.

### 2.6 [MEDIUM] Any-app `nil_uuid` sentinel not honored on the check path (check vs list inconsistency)

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/access_policies/store.rs:132-135`
  (`fetch_direct_policies`), `205-208` (`fetch_resource_group_policies`), `241-244`
  (`fetch_type_level_policies`), `464-467` (`fetch_owner_scoped_policies`).

What's wrong: `context_app_ids=[nil_uuid]` is the documented "any app" sentinel
(`APP_AUTHORIZATION.md §5/§10`, `POLICY_SEMANTICS.md §3.2`) that must match every requesting app.
The listing path does this correctly with `context_app_ids && ARRAY[$app, nil]` (e.g. `store.rs:637`),
but every check-path fetch uses diesel `.contains(vec![app.id])`, which emits
`context_app_ids @> ARRAY[app_id]` with no nil term. For a real (non-nil) app, a `[nil_uuid]` policy
does not contain `app_id`, so it is filtered out and never considered. The engine does not
compensate — `PolicyView` carries no `context_app_ids` to re-check.

Impact: wrong-deny that breaks a documented feature. Truly-public / any-app shares
(`context_app_ids=[nil_uuid]`) appear in a user's listing (list path includes nil) but return 403
when fetched/mutated through a real app (check path omits nil). Fails closed, so it is a
correctness/availability bug, not an escalation — but it silently defeats public sharing and produces
list/detail inconsistency. Anonymous/no-origin requests coincidentally match because the sentinel app
id is `nil_uuid`.

Remediation: make the check-path filter match the listing path —
`context_app_ids && ARRAY[app_id, nil_uuid]` in all four fetch methods. Add a test mirroring
`APP_AUTHORIZATION.md §10`: a `[nil_uuid]` policy must be honored by check for an arbitrary real app,
and check must agree with listing.

### 2.7 [MEDIUM] Anonymous sentinel app `no_origin()` is `trusted:true`

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/apps/mod.rs:184-197` (`trusted:true` at `:190`).

What's wrong: the sentinel app returned when no token/origin/SA token resolves is constructed
`trusted: true`. The engine's owner-trust shortcut fires when `app.trusted && subject.user_id()`
(`check.rs:89`) and skips all per-resource Deny evaluation. The finding was originally filed as a
latent foot-gun, but the verifier found it is **reachable today** via the key-access path: a
non-browser client sending only `x-filez-key-access: <uid>.<key>` (no Origin, no bearer) gets
`requesting_app = no_origin` (trusted) **and** `Subject::User` (key-access resolves a real
`FilezUser`, `subject_from_filez` branches solely on `user.is_some()`). The trusted shortcut then
bypasses any Deny policy on that user's own resource.

Impact: a Deny-precedence bypass for key-access (and potentially session) users on their own denied
resources. Bounded to the user's own data (owner equality still gates it), so not high/critical, but
a present-day authorization-correctness defect, not defense-in-depth only. It also compounds §2.3
(anonymous request resolving to a trusted app id).

Remediation: set `trusted: false` on the anonymous/no-origin sentinel. Trust must be an explicit
property of registered, credential-verified apps only, never a fallback default. Add a test that a
key-access user's own-resource Deny is honored.

### 2.8 [MEDIUM] BFF forwards dev identity headers (`x-realtime-user-id` / `x-filez-user-id`) unconditionally

- Confidence: high
- Location: `apis/cloud/authz-admin/server/src/http_api/forwarder.rs:30-34` (`IDENTITY_HEADERS`),
  `:52-67` (`require_identity_header`), `:73-85` (`build_forwarding_headers`); realtime side
  `apis/cloud/realtime/server/src/http_api/authentication/middleware.rs:70-128`.

What's wrong: the BFF whitelists `x-realtime-user-id` and `x-filez-user-id` as accepted identity
headers (also satisfying its anti-anonymous guard) with no environment gate, despite being described
as dev-only unauthenticated identity assertions. filez ignores `x-filez-user-id` (zero references —
good). But the realtime upstream, which **is** in this monorepo, trusts `x-realtime-user-id`
unconditionally: `middleware.rs:70-75` reads the header, `:103-128` resolves it to `requesting_user`
with no flag guard (only the `?user=` query fallback is gated by `enable_dev_user_query_auth`). The
middleware's own doc-comment calls this a "dev stub". So an attacker-set `x-realtime-user-id:
<victim-uuid>` is accepted by the BFF and trusted by realtime → cross-user impersonation on the
realtime plane.

Impact: real cross-user impersonation on realtime. Downgraded to medium only because realtime is an
explicitly pre-production chat MVP whose production introspector swap is deferred to a named future
round — a known in-progress auth state.

Remediation: gate the two dev headers behind an explicit dev/build flag in the BFF (drop from
`IDENTITY_HEADERS` in production builds). Independently, make realtime reject `x-realtime-user-id`
unless a verified bearer token is present.

### 2.9 [LOW] KeyAccess auth uses unsalted SHA-256 with a non-constant-time compare

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/key_access/mod.rs:113-145` (hash+compare at 127-131;
  storage at 80-82).

What's wrong: API-key auth computes an unsalted single-round SHA-256 of the presented secret and
compares it to the stored `key_hash` with `==` on the hex `String` (short-circuits on first differing
byte, not constant-time). No salt, no pepper, no KDF. The row is fetched by attacker-supplied
`user_id` before the secret check.

Impact: defense-in-depth hardening gap on the auth hot path, not a directly exploitable bypass. Keys
are generated via CSPRNG `generate_id(100)` (~595 bits entropy), so offline brute force and rainbow
tables are impractical and the timing channel only leaks timing on the stored hash (still needs a
SHA-256 preimage). Still worth fixing: no protection layering if `key_access` leaks, and a
non-constant-time compare.

Remediation: store API keys with argon2id (or at least HMAC-SHA256 + server-side pepper) and compare
with a constant-time primitive (`subtle::ConstantTimeEq` / `ring::constant_time`).

---

## 3. Correctness findings

### 3.1 [HIGH] `POST /api/users/list` panics (`todo!()`) on every call

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/users/mod.rs:186-196` (body is `todo!()`); handler
  `http_api/users/list.rs:40`; route `api_router.rs:73`.

What's wrong: `FilezUser::list_with_user_access` has a `todo!()` body and the handler calls it
unconditionally with no super-admin/owner guard. Any authenticated caller who passes the auth
middleware triggers the panic on every invocation.

Impact: the endpoint is 100% non-functional for every caller. Note: no `panic = "abort"` in any
`Cargo.toml` and no `CatchPanic` layer, so under default unwind this is a dropped connection / 500,
**not** a worker crash or multi-request DoS. Still a guaranteed-broken shipped, routed endpoint.

Remediation: implement `list_with_user_access` (mirror the other `list_with_user_access` methods /
the keyset planner) or return a proper `NotImplemented` `FilezError` instead of `todo!()`. Add a
smoke test.

### 3.2 [LOW] User deletion leaves inbound subject-targeted policies and group memberships intact

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/users/mod.rs:215-259` (`soft_delete_one`) vs
  `models/access_policies/mod.rs:678-692` (`delete_all_by_subject`) and
  `user_groups/mod.rs:588-628` (group-deletion cleanup).

What's wrong: group deletion deletes all `access_policies` where the group is the subject and reports
the dropped count. User deletion has no equivalent — policies with `subject_type=User, subject_id=U`
survive, and U's `user_user_group_members` rows are not removed (`soft_delete_one` only transfers
owned groups). These become dangling grants keyed to a subject id that is no longer a live account.
Because `apply_one` re-matches a returning login by `(idp_id, external_user_id)`/email with no
`deleted` filter, a re-authenticated user rematches the same row and the stale rows re-grant access.

Impact: data-hygiene / latent-grant divergence and incorrect "who can access X" audit reasoning
after deletions. In isolation low; it amplifies §2.4 (the missing deleted-auth gate) and any id reuse.

Remediation: in the same transaction as `soft_delete_one`, delete/revoke `access_policies` where
`(subject_type=User, subject_id=user_id)` (mirror `delete_all_by_subject`) and delete the user's
`user_user_group_members` rows; return affected counts for the audit-log entry. Add a test asserting
no live subject-targeted policy or membership row remains for a deleted user.

---

## 4. Performance findings (scaling / latency)

All performance findings share a root theme: **the optimized Phase-3 keyset listing engine in
`list.rs` is built, tested, and trigger-maintained, but is not wired into any HTTP handler; the
production read path is the O(N) Phase-1 fold the design explicitly rejected.**

### 4.1 [HIGH] Production listing runs the explicitly-rejected O(N) materialization; the entire Phase-3 keyset engine is dead code

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/access_policies/mod.rs:509-567` (`list_paginated`,
  zero callers); every scoped list endpoint calls `get_all_resources_with_user_access`
  (`mod.rs:433-481`) → `mows_auth_core::list_visible_resource_ids` →
  `FilezPolicyStore::list_visible_resource_ids` (`store.rs:273`).

What's wrong: `list_paginated`/`ListingCursor`/`next_cursor` appear in no handler (grep). Every
scoped list endpoint (file_groups, jobs, user_groups, access_policies, storage_quotas, tags)
delegates to the Phase-1 fold: fetch every allowed id, fold allow-minus-deny in a HashSet, return the
full `Vec<Uuid>`, then the caller does `.filter(id.eq_any(all_ids))` + ORDER BY + OFFSET/LIMIT and
`total_count = ids.len()`. This is exactly the UNION+EXCEPT / OFFSET / full-count shape `LISTING.md
§2` says breaks at scale.

Impact: at the design target (1M policies, 10M files) a list call materializes the caller's entire
accessible-id set into memory, ships it as a giant `= ANY($1)` array, sorts, and OFFSET-paginates —
multi-second latency + large per-request memory + a full-count scan every call. No correctness or
disclosure impact (the fold computes the same set). Note: under the dominant real-world case
(owner-owned ~1k ids + ~100 shared) it is tens of ms, not multi-second — this is a scale/DoS and
wasted-engine gap, not a today-under-normal-load outage.

Remediation: wire the scoped list handlers to `AccessPolicy::list_paginated` (the keyset planner) and
drop the fold from the hot path — or explicitly document Phase-3 as not enabled and gate the scale
target accordingly. Do not ship cover-table trigger cost while the read path ignores it.

### 4.2 [MEDIUM] Unbounded owned-set fetch + `= ANY(huge)` + full count in the fold path

- Confidence: high
- Location: `store.rs:308-318` (step 1, no LIMIT); callers `file_groups/mod.rs:172-184`,
  `access_policies/mod.rs:581-595`, `tag_members/mod.rs:347-476`.

What's wrong: step 1 runs `SELECT id FROM {table} WHERE owner_id = $1` with no LIMIT, loads every
owned id, and the engine returns the full difference set. Callers then `.filter(id.eq_any(...))`,
order, offset/limit, and `total_count = ...len()`. Nothing bounds the intermediate set to page size.
For tags-on-files the accessible type is File (10M table); tag_members is worse — it loads all
matching tag rows and paginates in Rust.

Impact: memory + latency scale with total accessible-set size, not page. A power user owning ~1M
files materializes ~1M UUIDs per tags-list call; OFFSET redoes the full fold per page; full count
every call. Performance/DoS-at-scale only — the returned ids are correctly authorized.

Remediation: migrate callers to keyset-paginated streaming (`list_paginated`) so no source
materializes more than O(page_size) rows; drop `len()`-based `total_count` for the keyset
"more-available" indicator (`LISTING.md §5.1/§5.4`).

### 4.3 [LOW] Per-candidate `is_denied` is a sequential N+1 with a fresh pooled connection each call

- Confidence: high (latent — Phase-3 not yet reachable)
- Location: `utils/mows-auth-core/src/list.rs:589-596` (`merge_streams_with_deny_check`) →
  `PolicyStoreDenyChecker::is_denied` (`list.rs:436`) → `FilezPolicyStore::is_denied`
  (`store.rs:1048`, `pool.get()` at `:1061`).

What's wrong: the merge calls `is_denied` once per surviving non-owned candidate, each a SQL round
trip that acquires its own pool connection. `LISTING.md §5.3` prescribes batching every
`page_size/4` candidates with ANY predicates, and `§13` mandates one connection per request; neither
is implemented.

Impact: a page of N candidates costs up to N sequential Deny queries + N connection checkouts; under
sparse-access/high-Deny workloads a 50-item page can issue hundreds of serial round trips and churn
connections, risking pool exhaustion. Results stay correct. Latent today (only reachable via the
unwired `list_paginated`).

Remediation: batch Deny checks with `ANY()` over a candidate window (`page_size/4`) and reuse one
per-request connection for the whole merge. Add candidates_seen/deny_checks instrumentation.

### 4.4 [LOW] Large-user-group cover table is maintained but never read

- Confidence: high
- Location: `list.rs:889-895` and `963-965` (planner uses `DirectUserGroupStream` for all groups);
  `LargeUserGroupCoverStream` defined `list.rs:1303-1372` but never constructed.

What's wrong: the planner never consults `materialize_uga` to pick the cover-backed stream; it always
builds `DirectUserGroupStream`. `LargeUserGroupCoverStream` / `stream_large_user_group_cover_resources`
are trigger + reconciler maintained (migration 7 triggers, hourly reconcile
`background_tasks/mod.rs:112`, daily flag recompute `:146`) but no read path consumes them. Its
`source()` also wrongly returns `StreamSource::DirectUserGroup` (`list.rs:1343`).

Impact: the write-side cost (a trigger on every `access_policies` INSERT/UPDATE/DELETE + an hourly
full reconcile) buys zero read benefit. At 1000+ member groups the planner runs the live join —
exactly what the cover was built to avoid. Dead-read-path + pure write overhead; no correctness
impact.

Remediation: wire the planner to pick `LargeUserGroupCoverStream` for groups with
`materialize_uga=true` (and fix its `source()` tag to a dedicated variant), or defer the cover
triggers/reconciler until the read path consumes them.

### 4.5 [LOW] Name-sorted listings on live-join paths have no supporting index

- Confidence: high
- Location: `apis/cloud/filez/server/src/models/file_groups/mod.rs` (SortOrder Name arm ~line 378;
  fold callers `order_by name` ~184+); hot-path index migration
  `migrations/00000000000009_listing_hot_path_indexes/up.sql`.

What's wrong: cover tables carry `_by_name` indexes, but the live-join and fold list paths sort by
resource name with no `files(name)` / `file_groups(name)` index. The hot-path migration creates only
created/modified/owner-created keys and comments that `files` is "the only resource type whose
listings hit the cover-table fast path today". Any name-sorted, non-cover-backed listing falls back
to a heap sort over the joined/filtered set (for the fold, over the entire accessible set before
OFFSET).

Impact: name-sorted pages over large candidate sets pay a full sort and work_mem pressure at scale
rather than an index walk. Pure performance; no security impact.

Remediation: add name indexes for the resource tables that support name sorting on live paths, or
restrict name sort to cover-backed sources; confirm with EXPLAIN at target scale.

---

## 5. Residual risk / not verified

### 5.1 Uncertain finding — cover-table staleness window (LOW, security)

- Location: `store.rs:1240-1323` (`cover_table_stream`), `is_denied` `store.rs:1048` (only
  `effect=0`).

The cover streams yield Public/ServerMember/large-group rows with no re-validation against
`access_policies`; the only post-filter (`is_denied`) checks for a Deny, never re-confirms the Allow
still exists. Verified structural claim: a stale cover row surfaces.

Correction to the filing: the lead scenario (revoke) is **refuted** — `revoke_one` is a normal
UPDATE, which fires the row trigger and synchronously DELETEs the cover row in the same transaction,
so revoke (including bulk ORM revoke) heals immediately. The real uncovered vector is **expiry**:
`access_policy_contributes_to_cover` embeds `(expires_at IS NULL OR expires_at > now())`, but expiry
is the passage of time, not a row write, so no trigger fires. An expired Public/ServerMember Allow
lingers in the cover until the hourly reconciler heals it (the loop sleeps before its first tick, so
worst-case drift is ~1h). The trigger-bypass path (raw COPY/TRUNCATE/`session_replication_role`) is
not reachable through normal application code.

Net: a genuine bounded (≤ ~1h) over-disclosure window exists for cover-sourced **expiring** Allows,
not revoked ones. Low severity holds. Marked uncertain because the exploit mechanism differs from the
original filing.

Remediation: shorten the cover reconcile interval (or run the reconciler before the first sleep), or
add a cheap Allow-existence re-check for cover-sourced candidates in the merge (analogous to
`is_denied`), and add the `LISTING.md §16` cover-consistency random-workload test to CI.

### 5.2 Coverage gaps

- **Realtime upstream** was originally out of scope; it turned out to be in-repo and its
  `x-realtime-user-id` trust was verified (§2.8). Its planned production introspector (named future
  round) was not reviewed.
- **Zitadel introspection internals** (`introspector.introspect`) were treated as a trusted boundary;
  token-forgery resistance at the IdP was not independently audited.
- **Phase-3 listing engine** (`list_paginated` and the merge/deny/cover streams) is verified for
  correctness-in-isolation but is dead code at the HTTP boundary today; its behavior under real
  concurrency was not load-tested (see §4.1, §4.3).

### 5.3 Informational — verified sound, no defect

- **Registry identifier validation** (`registry.rs:33-43` `is_safe_identifier`, `129-170`
  `validate_entry`, `108-117` `new`; filez singleton `access_policies/check.rs:135-181`): every
  table/column identifier spliced by `store.rs` comes from a `ResourceAuthInfo` validated at
  construction against `^[a-z][a-z0-9_]*$` (hand-rolled char check, no ReDoS/multiline-`$` surface),
  built once via `OnceLock` + `.expect(...)` (bad identifier panics at first access, never reaches
  SQL). `resource_type` reaches `lookup` as a server-side enum discriminant, never a raw client
  string. Safe by construction. Keep the registry as the single identifier source and never
  interpolate a table/column name from anywhere else.
- **Keyset cursor / pagination** (`list.rs:268-272` `ListingCursor`; binds at
  `store.rs:565-566,693-694,817-818,1013-1014,1308-1309`; LIMIT binds at
  `store.rs:567,573,695,705,819,829,1015,1021,1304`): the cursor is a typed struct
  (`sort_key: NaiveDateTime`, `resource_id: Uuid`) reaching SQL only as bound `$` parameters inside
  inline tuple comparisons; only the registry-validated id column is interpolated. LIMIT is a
  `usize`→`i64::try_from` bound BigInt; ORDER BY is hardcoded. No base64/string cursor decode reaches
  SQL. Not an injection vector (and not attacker-reachable today — no wired caller).

---

## 6. Prioritized remediation order

1. **§2.1 multi-resource mis-attribution** — carry `resource_id` on `PolicyView`, delete
   `find_owning_resource`; this is an active cross-tenant escalation.
2. **§2.2 tag-search SQL injection** — parameterize the LIKE predicates; active full-DB read oracle.
3. **§2.4 deleted-user auth gate** + **§2.3 origin-header app identity** — both are active
   access-control bypasses; fix the `deleted` gate and remove origin-derived app identity together
   with **§2.7** (`no_origin` `trusted:false`).
4. **§2.5 owner-scoped Deny in listing** and **§2.6 nil sentinel on check path** — align list and
   check semantics in both directions.
5. **§3.1 `users/list` panic** — implement or return `NotImplemented`.
6. **§2.8 BFF/realtime dev headers** — gate behind a build flag.
7. **§4.1/§4.2 wire the Phase-3 keyset engine** into the read path (or explicitly gate the scale
   target); then **§4.3/§4.4/§4.5** follow once the engine is live.
8. Hardening: **§2.9** key hashing, **§3.2** deletion cleanup parity, **§5.1** cover expiry window.

---

## 7. Resolution (2026-07-13)

All findings addressed in this branch. Every fix ships with a DB-free regression
test (unit / `debug_query` SQL-shape / source-guard) unless noted; full workspace
compiles clean and all non-network tests pass.

### Security & correctness — fixed
- **§2.1** `PolicyView.resource_id` added; `check` groups direct + resource-group
  policies strictly by it; `find_owning_resource` stub deleted. Both `From` impls
  (filez + realtime) populate it. Tests: order-independent attribution + Deny-not-stripped
  (proven to fail on the old bucketing).
- **§2.2** tag search parameterized via bound `ILIKE` + metacharacter escape + length cap.
- **§2.3** app identity no longer derived from `Origin`; anonymous/unknown-client → non-trusted
  `no_origin` sentinel; SA-token path kept. Residual: the §8 hard 403-UnknownApp needs first-party
  SPA `client_id` registration in `apps.external_client_id` (no config value exists today —
  `OIDC_CLIENT_ID` is the API introspection client). Flagged for ops.
- **§2.4 / §3.2** `deleted` gate on every credential path (token/key/session/impersonation);
  `soft_delete_one` now revokes keys, drops subject-targeted policies, removes memberships in-tx.
- **§2.5** listing fold applies OwnedByOwner Deny (and Allow) with check-parity precedence.
- **§2.6** all check-path + fold app filters use `&& ARRAY[app, nil]` (any-app sentinel).
- **§2.7** `no_origin` sentinel is `trusted: false`.
- **§2.8** dev identity headers gated behind runtime `allow_dev_identity_headers` (default off) in
  the BFF; realtime `x-realtime-user-id` gated behind `enable_dev_user_query_auth`.
- **§2.9** API-key hash compared with `subtle::ConstantTimeEq` (argon2id intentionally not used —
  keys are 595-bit CSPRNG; documented).
- **§3.1** `users/list` implemented (was `todo!()` panic); excludes soft-deleted accounts.

### Performance — done / staged
- **§4.5** name-sort indexes added (migration 00000000000019).
- **§5.1** cover reconciler runs before the first sleep (caps expiry drift from boot).
- **§4.4** `LargeUserGroupCoverStream::source()` fixed to a dedicated `LargeUserGroupMaterialized`
  variant (was mis-tagged `DirectUserGroup`).
- **§4.1/§4.2** keyset pagination wired into `list_files` for the default `created_time DESC` sort
  (O(page_size) seek vs O(offset) scan on the 10M-row files join); explicit sorts keep OFFSET
  (hybrid — keyset order is created_time DESC only). Additive `cursor`/`next_cursor` on the wire;
  `openapi.json` + rust client regenerated. **Follow-up:** run `scripts/codegen.sh` (docker) to
  regen the TS client; frontend adopts `cursor`/`next_cursor`; load-test before prod; migrate the
  remaining fold list endpoints the same way.
- **§4.3** DEFERRED — `is_denied` batching is in the k-way merge, still unwired at the HTTP
  boundary (`list_files` is a direct group-scoped query, not the access-fold merge). Revisit when
  the fold endpoints migrate to the keyset engine.
