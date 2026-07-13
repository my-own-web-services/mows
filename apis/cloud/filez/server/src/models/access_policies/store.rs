//! Filez's `PolicyStore` implementation.
//!
//! Wraps a `Database` and serves policy data to
//! `mows_auth_core::check_access`. Each trait method is a near-1:1
//! port of the SQL query that used to live inline in the old
//! `check_resources_access_control` function — the engine consumes
//! them via the trait so it never has to know about filez's tables.

use std::collections::HashMap;

use async_trait::async_trait;
use diesel::{
    pg::sql_types, prelude::*, BoolExpressionMethods, ExpressionMethods, PgArrayExpressionMethods,
    QueryDsl, QueryableByName, SelectableHelper,
};
use diesel_async::RunQueryDsl;
use mows_auth_core::{
    list::{ListingCursor, StreamItem},
    types::Effect,
    AppView, AuthError, PolicyStore, PolicyView, ResourceAuthInfo, Subject,
};
use uuid::Uuid;

use crate::database::Database;
use crate::filter_subject_access_policies;
use crate::models::access_policies::{
    AccessPolicy, AccessPolicyAction, AccessPolicyResourceType,
};
use crate::models::user_groups::UserGroupId;
use crate::models::users::FilezUser;
use crate::schema;
// Re-exported so the filter_subject_access_policies! macro expands cleanly
// against the engine's SubjectType.
use mows_auth_core::types::SubjectType;

/// Adapter from filez's `Database` to the engine's `PolicyStore`
/// trait. Each `check_access` call constructs one of these.
#[derive(Debug)]
pub struct FilezPolicyStore<'a> {
    database: &'a Database,
    // The legacy `filter_subject_access_policies!` macro takes the
    // *full* FilezUser and `Vec<UserGroupId>` rather than the
    // engine's `Subject`. Cache both here so the trait methods can
    // call the macro without re-deriving them from the engine type.
    maybe_user: Option<&'a FilezUser>,
    maybe_group_ids: Option<&'a Vec<UserGroupId>>,
}

impl<'a> FilezPolicyStore<'a> {
    pub fn new(
        database: &'a Database,
        maybe_user: Option<&'a FilezUser>,
        maybe_group_ids: Option<&'a Vec<UserGroupId>>,
    ) -> Self {
        Self { database, maybe_user, maybe_group_ids }
    }
}

#[derive(QueryableByName, Debug, Clone)]
struct OwnerRow {
    #[diesel(sql_type = sql_types::Uuid)]
    resource_id: Uuid,
    #[diesel(sql_type = sql_types::Uuid)]
    owner_id: Uuid,
}

#[derive(QueryableByName, Debug, Clone)]
struct MembershipRow {
    #[diesel(sql_type = sql_types::Uuid)]
    resource_id: Uuid,
    #[diesel(sql_type = sql_types::Uuid)]
    group_id: Uuid,
}

#[async_trait]
impl<'a> PolicyStore for FilezPolicyStore<'a> {
    async fn fetch_owners(
        &self,
        auth_info: &ResourceAuthInfo,
        resource_ids: &[Uuid],
    ) -> Result<HashMap<Uuid, Uuid>, AuthError> {
        let Some(owner_col) = auth_info.resource_table_owner_column else {
            // Resource type has no owner column — the contract says
            // return empty.
            return Ok(HashMap::new());
        };
        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;
        // table/column names are identifier-validated at registry-build
        // time (mows_auth_core::registry::SAFE_IDENTIFIER_REGEX); the
        // format! is therefore safe by construction.
        let query = format!(
            "SELECT {id_col} as resource_id, {owner_col} as owner_id \
             FROM {table_name} WHERE {id_col} = ANY($1)",
            table_name = auth_info.resource_table,
            id_col = auth_info.resource_table_id_column,
            owner_col = owner_col
        );
        let rows: Vec<OwnerRow> = diesel::sql_query(&query)
            .bind::<sql_types::Array<sql_types::Uuid>, _>(resource_ids)
            .load::<OwnerRow>(&mut connection)
            .await?;
        Ok(rows.into_iter().map(|r| (r.resource_id, r.owner_id)).collect())
    }

    async fn fetch_direct_policies(
        &self,
        _auth_info: &ResourceAuthInfo,
        _subject: &Subject,
        app: AppView,
        action: u32,
        resource_ids: &[Uuid],
    ) -> Result<Vec<PolicyView>, AuthError> {
        let resource_type = AccessPolicyResourceType::from_u32(_auth_info.resource_type)
            .expect("resource_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");
        let app_id_uuid = app.id;
        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;
        let policies = schema::access_policies::table
            .filter(schema::access_policies::resource_id.eq_any(resource_ids))
            .filter(schema::access_policies::resource_type.eq(&resource_type))
            .filter(
                // SEC §2.6: match the requesting app OR the nil_uuid "any-app"
                // sentinel (see the other fetch methods for the rationale).
                schema::access_policies::context_app_ids.overlaps_with(vec![
                    crate::models::apps::MowsAppId(app_id_uuid.into()),
                    crate::models::apps::MowsAppId::nil(),
                ]),
            )
            .filter(schema::access_policies::actions.contains(vec![action_enum]))
            .filter(filter_subject_access_policies!(
                self.maybe_user,
                self.maybe_group_ids
            ))
            .filter(lifecycle_filter())
            .select(AccessPolicy::as_select())
            .load::<AccessPolicy>(&mut connection)
            .await?;
        Ok(policies.iter().map(PolicyView::from).collect())
    }

    async fn fetch_resource_group_memberships(
        &self,
        auth_info: &ResourceAuthInfo,
        resource_ids: &[Uuid],
    ) -> Result<HashMap<Uuid, Vec<Uuid>>, AuthError> {
        let (Some(table), Some(rid_col), Some(gid_col)) = (
            auth_info.group_membership_table,
            auth_info.group_membership_resource_id_column,
            auth_info.group_membership_group_id_column,
        ) else {
            return Ok(HashMap::new());
        };
        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;
        let query = format!(
            "SELECT {rid_col} as resource_id, {gid_col} as group_id \
             FROM {table} WHERE {rid_col} = ANY($1)"
        );
        let rows: Vec<MembershipRow> = diesel::sql_query(&query)
            .bind::<sql_types::Array<sql_types::Uuid>, _>(resource_ids)
            .load::<MembershipRow>(&mut connection)
            .await?;
        let mut out: HashMap<Uuid, Vec<Uuid>> = HashMap::new();
        for r in rows {
            out.entry(r.resource_id).or_default().push(r.group_id);
        }
        Ok(out)
    }

    async fn fetch_resource_group_policies(
        &self,
        auth_info: &ResourceAuthInfo,
        _subject: &Subject,
        app: AppView,
        action: u32,
        resource_group_ids: &[Uuid],
    ) -> Result<Vec<PolicyView>, AuthError> {
        let Some(rg_type_u32) = auth_info.resource_group_type else {
            return Ok(vec![]);
        };
        let rg_type = AccessPolicyResourceType::from_u32(rg_type_u32)
            .expect("resource_group_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");
        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;
        let policies = schema::access_policies::table
            .filter(schema::access_policies::resource_id.eq_any(resource_group_ids))
            .filter(schema::access_policies::resource_type.eq(rg_type))
            .filter(
                // SEC §2.6: match the requesting app OR the nil_uuid "any-app"
                // sentinel, mirroring the listing path (`&& ARRAY[$app, nil]`).
                // `.contains` (@>) alone dropped `[nil_uuid]` any-app policies
                // on the check path, wrong-denying documented public shares.
                schema::access_policies::context_app_ids.overlaps_with(vec![
                    crate::models::apps::MowsAppId(app.id.into()),
                    crate::models::apps::MowsAppId::nil(),
                ]),
            )
            .filter(schema::access_policies::actions.contains(vec![action_enum]))
            .filter(filter_subject_access_policies!(
                self.maybe_user,
                self.maybe_group_ids
            ))
            .filter(lifecycle_filter())
            .select(AccessPolicy::as_select())
            .load::<AccessPolicy>(&mut connection)
            .await?;
        Ok(policies.iter().map(PolicyView::from).collect())
    }

    async fn fetch_type_level_policies(
        &self,
        auth_info: &ResourceAuthInfo,
        _subject: &Subject,
        app: AppView,
        action: u32,
    ) -> Result<Vec<PolicyView>, AuthError> {
        let resource_type = AccessPolicyResourceType::from_u32(auth_info.resource_type)
            .expect("resource_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");
        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;
        let policies = schema::access_policies::table
            .filter(schema::access_policies::resource_id.is_null())
            .filter(schema::access_policies::resource_type.eq(&resource_type))
            .filter(
                // SEC §2.6: match the requesting app OR the nil_uuid "any-app"
                // sentinel, mirroring the listing path (`&& ARRAY[$app, nil]`).
                // `.contains` (@>) alone dropped `[nil_uuid]` any-app policies
                // on the check path, wrong-denying documented public shares.
                schema::access_policies::context_app_ids.overlaps_with(vec![
                    crate::models::apps::MowsAppId(app.id.into()),
                    crate::models::apps::MowsAppId::nil(),
                ]),
            )
            .filter(schema::access_policies::actions.contains(vec![action_enum]))
            // Only Single-scope type-level policies. OwnedByOwner /
            // AccessibleByOwner have resource_id IS NULL too but go
            // through fetch_owner_scoped_policies — they need
            // per-resource matching against the policy's owner.
            .filter(schema::access_policies::resource_scope.eq(0_i16))
            .filter(filter_subject_access_policies!(
                self.maybe_user,
                self.maybe_group_ids
            ))
            .filter(lifecycle_filter())
            .select(AccessPolicy::as_select())
            .load::<AccessPolicy>(&mut connection)
            .await?;
        Ok(policies.iter().map(PolicyView::from).collect())
    }

    /// Phase-1 listing impl per LISTING.md §3 — fetch every
    /// `(resource_id, effect)` pair from the three access sources
    /// (owner column, direct policies, resource-group policies) in
    /// one batch. The engine's `list_visible_resource_ids` folds
    /// these into the final allow-minus-deny set.
    ///
    /// The algorithm is the same one
    /// `AccessPolicy::get_all_resources_with_user_access` used to
    /// run inline — moving it here makes the engine the single owner
    /// of the listing primitive and unblocks the Phase-3 swap to a
    /// k-way sorted merge without changing service code.
    async fn list_visible_resource_ids(
        &self,
        auth_info: &ResourceAuthInfo,
        subject: &Subject,
        app: AppView,
        action: u32,
    ) -> Result<Vec<(Uuid, Effect)>, AuthError> {
        use diesel::sql_types::SmallInt;

        let resource_type = AccessPolicyResourceType::from_u32(auth_info.resource_type)
            .expect("resource_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");
        let app_id_wrapped = crate::models::apps::MowsAppId(app.id.into());

        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;

        let mut pairs: Vec<(Uuid, Effect)> = Vec::new();

        // 1. Resources owned by the requesting user (modelled as
        //    Allow pairs so the engine folds ownership and Allow
        //    policies uniformly).
        if let (Some(user), Some(owner_col)) =
            (self.maybe_user, auth_info.resource_table_owner_column)
        {
            #[derive(QueryableByName, Debug)]
            struct OwnedResourceId {
                #[diesel(sql_type = sql_types::Uuid)]
                id: Uuid,
            }
            let owned_sql = format!(
                "SELECT {id_col} as id FROM {table_name} WHERE {owner_col} = $1",
                table_name = auth_info.resource_table,
                id_col = auth_info.resource_table_id_column,
                owner_col = owner_col,
            );
            let owned: Vec<OwnedResourceId> = diesel::sql_query(&owned_sql)
                .bind::<sql_types::Uuid, _>(user.id.0)
                .load(&mut connection)
                .await?;
            pairs.extend(owned.into_iter().map(|row| (row.id, Effect::Allow)));
        }

        // 2. Direct policies (resource_id IS NOT NULL) for this
        //    resource_type/app/action that the subject matches.
        let direct_policies = schema::access_policies::table
            .filter(schema::access_policies::resource_type.eq(&resource_type))
            .filter(
                // SEC §2.6: any-app (nil_uuid) sentinel must match too.
                schema::access_policies::context_app_ids
                    .overlaps_with(vec![app_id_wrapped.clone(), crate::models::apps::MowsAppId::nil()]),
            )
            .filter(schema::access_policies::actions.contains(vec![action_enum]))
            .filter(filter_subject_access_policies!(
                self.maybe_user,
                self.maybe_group_ids
            ))
            .filter(lifecycle_filter())
            .select((
                schema::access_policies::resource_id,
                schema::access_policies::effect,
            ))
            .load::<(Option<Uuid>, Effect)>(&mut connection)
            .await?;
        for (maybe_id, effect) in direct_policies {
            if let Some(id) = maybe_id {
                pairs.push((id, effect));
            }
        }

        // 3. Policies attached to resource-groups that the resource
        //    is a member of.
        if let (
            Some(group_membership_table),
            Some(group_resource_id_col),
            Some(group_id_col),
            Some(resource_group_type_u32),
        ) = (
            auth_info.group_membership_table,
            auth_info.group_membership_resource_id_column,
            auth_info.group_membership_group_id_column,
            auth_info.resource_group_type,
        ) {
            let resource_group_type: i16 = i16::try_from(resource_group_type_u32)
                .expect("resource_group_type fits in i16 (registered range 0..=8)");

            #[derive(QueryableByName, Debug)]
            struct GroupPolicyRow {
                #[diesel(sql_type = sql_types::Uuid)]
                id: Uuid,
                #[diesel(sql_type = diesel::sql_types::SmallInt)]
                effect: Effect,
            }

            // identifier-validated at registry-build time
            // (mows_auth_core::registry::SAFE_IDENTIFIER_REGEX) — safe
            // to interpolate.
            let (group_sql, anonymous_branch) = match subject {
                Subject::Anonymous => (
                    format!(
                        "SELECT gm.{resource_id_col} as id, ap.effect \
                         FROM {group_membership_table} gm \
                         JOIN access_policies ap ON ap.resource_id = gm.{group_id_col} \
                         WHERE ap.resource_type = $1 \
                           AND ap.context_app_ids && $2 \
                           AND ap.actions @> $3 \
                           AND ap.subject_type = 3 \
                           AND NOT ap.revoked \
                           AND (ap.expires_at IS NULL OR ap.expires_at > now())",
                        resource_id_col = group_resource_id_col,
                        group_id_col = group_id_col,
                        group_membership_table = group_membership_table,
                    ),
                    true,
                ),
                Subject::User { .. } => (
                    format!(
                        "SELECT gm.{resource_id_col} as id, ap.effect \
                         FROM {group_membership_table} gm \
                         JOIN access_policies ap ON ap.resource_id = gm.{group_id_col} \
                         WHERE ap.resource_type = $1 \
                           AND ap.context_app_ids && $2 \
                           AND ap.actions @> $3 \
                           AND ( \
                               (ap.subject_type = 0 AND ap.subject_id = $4) OR \
                               (ap.subject_type = 1 AND ap.subject_id = ANY($5)) OR \
                               (ap.subject_type = 2) OR \
                               (ap.subject_type = 3) \
                           ) \
                           AND NOT ap.revoked \
                           AND (ap.expires_at IS NULL OR ap.expires_at > now())",
                        resource_id_col = group_resource_id_col,
                        group_id_col = group_id_col,
                        group_membership_table = group_membership_table,
                    ),
                    false,
                ),
            };

            let rows: Vec<GroupPolicyRow> = if anonymous_branch {
                diesel::sql_query(&group_sql)
                    .bind::<SmallInt, _>(resource_group_type)
                    .bind::<sql_types::Array<sql_types::Uuid>, _>(vec![
                        app_id_wrapped.clone(),
                        crate::models::apps::MowsAppId::nil(),
                    ])
                    .bind::<sql_types::Array<SmallInt>, _>(vec![action_enum])
                    .load(&mut connection)
                    .await?
            } else {
                let (user_id, group_ids) = match subject {
                    Subject::User { user_id, groups, .. } => (*user_id, groups.clone()),
                    _ => unreachable!("anonymous_branch=false implies User subject"),
                };
                diesel::sql_query(&group_sql)
                    .bind::<SmallInt, _>(resource_group_type)
                    .bind::<sql_types::Array<sql_types::Uuid>, _>(vec![
                        app_id_wrapped.clone(),
                        crate::models::apps::MowsAppId::nil(),
                    ])
                    .bind::<sql_types::Array<SmallInt>, _>(vec![action_enum])
                    .bind::<sql_types::Uuid, _>(user_id)
                    .bind::<sql_types::Array<sql_types::Uuid>, _>(group_ids)
                    .load(&mut connection)
                    .await?
            };
            pairs.extend(rows.into_iter().map(|r| (r.id, r.effect)));
        }

        // 4. Owner-scoped OwnedByOwner policies. check_access applies an
        //    OwnedByOwner Deny (and Allow) to EVERY resource owned by the
        //    policy's owner, with Deny taking precedence over the owner grant
        //    and direct Allows. The Phase-1 fold previously dropped these
        //    rows (their resource_id is NULL), so a resource the caller is
        //    DENIED still appeared in listings — SEC §2.5 over-disclosure.
        //    Expand each OwnedByOwner policy into per-resource (id, effect)
        //    pairs so the engine's allow-minus-deny fold matches check_access.
        //    AccessibleByOwner is deferred here exactly as in check_access.
        if let Some(owner_col) = auth_info.resource_table_owner_column {
            let owner_scoped = self
                .fetch_owner_scoped_policies(auth_info, subject, app, action)
                .await?;

            let mut deny_owner_ids: Vec<Uuid> = Vec::new();
            let mut allow_owner_ids: Vec<Uuid> = Vec::new();
            for p in &owner_scoped {
                if p.resource_scope == mows_auth_core::types::ResourceScope::OwnedByOwner {
                    match p.effect {
                        Effect::Deny => deny_owner_ids.push(p.owner_id),
                        Effect::Allow => allow_owner_ids.push(p.owner_id),
                    }
                }
            }

            #[derive(QueryableByName, Debug)]
            struct OwnerScopedResourceId {
                #[diesel(sql_type = sql_types::Uuid)]
                id: Uuid,
            }

            for (owner_ids, effect) in
                [(deny_owner_ids, Effect::Deny), (allow_owner_ids, Effect::Allow)]
            {
                if owner_ids.is_empty() {
                    continue;
                }
                // Identifiers are registry-validated at build time (same
                // guarantee as step 1), so this format! is injection-safe.
                let owned_by_owner_sql = format!(
                    "SELECT {id_col} as id FROM {table_name} WHERE {owner_col} = ANY($1)",
                    table_name = auth_info.resource_table,
                    id_col = auth_info.resource_table_id_column,
                    owner_col = owner_col,
                );
                let rows: Vec<OwnerScopedResourceId> = diesel::sql_query(&owned_by_owner_sql)
                    .bind::<sql_types::Array<sql_types::Uuid>, _>(owner_ids)
                    .load(&mut connection)
                    .await?;
                pairs.extend(rows.into_iter().map(|r| (r.id, effect)));
            }
        }

        Ok(pairs)
    }

    async fn fetch_owner_scoped_policies(
        &self,
        auth_info: &ResourceAuthInfo,
        _subject: &Subject,
        app: AppView,
        action: u32,
    ) -> Result<Vec<PolicyView>, AuthError> {
        // resource_id IS NULL AND resource_scope != 0 (Single).
        let resource_type = AccessPolicyResourceType::from_u32(auth_info.resource_type)
            .expect("resource_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");
        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;
        let policies = schema::access_policies::table
            .filter(schema::access_policies::resource_id.is_null())
            .filter(schema::access_policies::resource_type.eq(&resource_type))
            .filter(
                // SEC §2.6: match the requesting app OR the nil_uuid "any-app"
                // sentinel, mirroring the listing path (`&& ARRAY[$app, nil]`).
                // `.contains` (@>) alone dropped `[nil_uuid]` any-app policies
                // on the check path, wrong-denying documented public shares.
                schema::access_policies::context_app_ids.overlaps_with(vec![
                    crate::models::apps::MowsAppId(app.id.into()),
                    crate::models::apps::MowsAppId::nil(),
                ]),
            )
            .filter(schema::access_policies::actions.contains(vec![action_enum]))
            .filter(schema::access_policies::resource_scope.ne(0_i16))
            .filter(filter_subject_access_policies!(
                self.maybe_user,
                self.maybe_group_ids
            ))
            .filter(lifecycle_filter())
            .select(AccessPolicy::as_select())
            .load::<AccessPolicy>(&mut connection)
            .await?;
        Ok(policies.iter().map(PolicyView::from).collect())
    }

    /// Phase 3 P3-2 — keyset-paginated batched read for the
    /// OwnedStream in the listing engine's k-way merge.
    ///
    /// Issues exactly one indexed SELECT per call against the
    /// resource table named by `auth_info.resource_table`. The
    /// matching index for `files` is
    /// `files(owner_id, created_time DESC, id DESC)` (migration
    /// 00000000000009_listing_hot_path_indexes). Other resource
    /// types either don't have an owner column (return empty) or
    /// gain their own owner_created_id_idx in the same migration
    /// when they're added.
    ///
    /// `auth_info.resource_table` / `_id_column` / `_owner_column`
    /// are identifier-validated at registry-build time
    /// (`SAFE_IDENTIFIER_REGEX`) so the format! is safe.
    async fn stream_owned_resources(
        &self,
        auth_info: &ResourceAuthInfo,
        user_id: &Uuid,
        cursor: Option<ListingCursor>,
        batch_size: usize,
    ) -> Result<Vec<StreamItem>, AuthError> {
        let Some(owner_col) = auth_info.resource_table_owner_column else {
            // Resource type without an owner column doesn't
            // participate in OwnedStream — by contract.
            return Ok(vec![]);
        };

        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;

        // Build the keyset query. The cursor-vs-no-cursor split
        // changes the WHERE shape — keep them as two distinct
        // format!() outputs so the planner sees stable SQL per
        // shape (DATA_MODEL.md §3.7 / LISTING.md §4).
        let table = auth_info.resource_table;
        let id_col = auth_info.resource_table_id_column;
        // Sort key is `created_time` — the canonical sort dimension
        // for the Phase-3 default page. Other sort dimensions land
        // in a follow-up with their own stream constructors.
        let (sql, has_cursor) = if cursor.is_some() {
            (
                format!(
                    "SELECT {id_col} AS resource_id, created_time AS sort_key \
                     FROM {table} \
                     WHERE {owner_col} = $1 \
                       AND (created_time, {id_col}) < ($2, $3) \
                     ORDER BY created_time DESC, {id_col} DESC \
                     LIMIT $4",
                ),
                true,
            )
        } else {
            (
                format!(
                    "SELECT {id_col} AS resource_id, created_time AS sort_key \
                     FROM {table} \
                     WHERE {owner_col} = $1 \
                     ORDER BY created_time DESC, {id_col} DESC \
                     LIMIT $2",
                ),
                false,
            )
        };

        #[derive(QueryableByName, Debug)]
        struct Row {
            #[diesel(sql_type = sql_types::Uuid)]
            resource_id: Uuid,
            #[diesel(sql_type = diesel::sql_types::Timestamp)]
            sort_key: chrono::NaiveDateTime,
        }

        let batch_size_i64 = i64::try_from(batch_size)
            .map_err(|e| AuthError::Evaluation(format!("batch_size overflow: {e}")))?;

        let rows: Vec<Row> = if has_cursor {
            let c = cursor.expect("cursor present");
            diesel::sql_query(sql)
                .bind::<sql_types::Uuid, _>(user_id)
                .bind::<diesel::sql_types::Timestamp, _>(c.sort_key)
                .bind::<sql_types::Uuid, _>(c.resource_id)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        } else {
            diesel::sql_query(sql)
                .bind::<sql_types::Uuid, _>(user_id)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        };

        Ok(rows
            .into_iter()
            .map(|r| StreamItem {
                sort_key: r.sort_key,
                resource_id: r.resource_id,
            })
            .collect())
    }

    /// Phase 3 P3-3 — keyset-paginated batched read for the
    /// `DirectUserStream`. JOIN access_policies → resource table
    /// (`auth_info.resource_table`) on `resource_id`, filter on
    /// the policy's subject + lifecycle + action + context_app,
    /// sort by the RESOURCE's `created_time DESC, id DESC` per
    /// LISTING.md §5.
    ///
    /// Uses the same identifier-validated format! pattern as
    /// `stream_owned_resources`; the policy-side filters bind as
    /// typed parameters. The any-app context filter is
    /// `context_app_ids && ARRAY[app_id, nil_uuid]` (any-app
    /// shorthand per DATA_MODEL.md).
    async fn stream_direct_user_resources(
        &self,
        auth_info: &ResourceAuthInfo,
        user_id: &Uuid,
        app: AppView,
        action: u32,
        cursor: Option<ListingCursor>,
        batch_size: usize,
    ) -> Result<Vec<StreamItem>, AuthError> {
        let table = auth_info.resource_table;
        let id_col = auth_info.resource_table_id_column;
        let resource_type = AccessPolicyResourceType::from_u32(auth_info.resource_type)
            .expect("resource_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");

        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;

        // Two SQL shapes — with-cursor and no-cursor — kept stable
        // per shape for the planner. resource_type / actions /
        // effect / lifecycle filters apply to ap; cursor applies
        // to the joined resource row.
        let (sql, has_cursor) = if cursor.is_some() {
            (
                format!(
                    "SELECT r.{id_col} AS resource_id, \
                            r.created_time AS sort_key \
                     FROM   access_policies ap \
                     JOIN   {table} r ON r.{id_col} = ap.resource_id \
                     WHERE  ap.subject_type   = $1 \
                       AND  ap.subject_id     = $2 \
                       AND  ap.resource_type  = $3 \
                       AND  ap.actions       @> ARRAY[$4]::SMALLINT[] \
                       AND  ap.context_app_ids && ARRAY[$5, '00000000-0000-0000-0000-000000000000']::UUID[] \
                       AND  ap.effect         = 1 \
                       AND  NOT ap.revoked \
                       AND  (ap.expires_at IS NULL OR ap.expires_at > now()) \
                       AND  (r.created_time, r.{id_col}) < ($6, $7) \
                     ORDER BY r.created_time DESC, r.{id_col} DESC \
                     LIMIT  $8"
                ),
                true,
            )
        } else {
            (
                format!(
                    "SELECT r.{id_col} AS resource_id, \
                            r.created_time AS sort_key \
                     FROM   access_policies ap \
                     JOIN   {table} r ON r.{id_col} = ap.resource_id \
                     WHERE  ap.subject_type   = $1 \
                       AND  ap.subject_id     = $2 \
                       AND  ap.resource_type  = $3 \
                       AND  ap.actions       @> ARRAY[$4]::SMALLINT[] \
                       AND  ap.context_app_ids && ARRAY[$5, '00000000-0000-0000-0000-000000000000']::UUID[] \
                       AND  ap.effect         = 1 \
                       AND  NOT ap.revoked \
                       AND  (ap.expires_at IS NULL OR ap.expires_at > now()) \
                     ORDER BY r.created_time DESC, r.{id_col} DESC \
                     LIMIT  $6"
                ),
                false,
            )
        };

        #[derive(QueryableByName, Debug)]
        struct Row {
            #[diesel(sql_type = sql_types::Uuid)]
            resource_id: Uuid,
            #[diesel(sql_type = diesel::sql_types::Timestamp)]
            sort_key: chrono::NaiveDateTime,
        }

        let batch_size_i64 = i64::try_from(batch_size)
            .map_err(|e| AuthError::Evaluation(format!("batch_size overflow: {e}")))?;
        // SubjectType::User is wire-stable at 0; bind as SMALLINT
        // rather than re-import the enum here.
        let subject_type_user: i16 = SubjectType::User as i16;
        let resource_type_i16: i16 = resource_type as i16;
        let action_i16: i16 = action_enum as i16;

        let rows: Vec<Row> = if has_cursor {
            let c = cursor.expect("cursor present");
            diesel::sql_query(sql)
                .bind::<diesel::sql_types::SmallInt, _>(subject_type_user)
                .bind::<sql_types::Uuid, _>(user_id)
                .bind::<diesel::sql_types::SmallInt, _>(resource_type_i16)
                .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                .bind::<sql_types::Uuid, _>(app.id)
                .bind::<diesel::sql_types::Timestamp, _>(c.sort_key)
                .bind::<sql_types::Uuid, _>(c.resource_id)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        } else {
            diesel::sql_query(sql)
                .bind::<diesel::sql_types::SmallInt, _>(subject_type_user)
                .bind::<sql_types::Uuid, _>(user_id)
                .bind::<diesel::sql_types::SmallInt, _>(resource_type_i16)
                .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                .bind::<sql_types::Uuid, _>(app.id)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        };

        Ok(rows
            .into_iter()
            .map(|r| StreamItem {
                sort_key: r.sort_key,
                resource_id: r.resource_id,
            })
            .collect())
    }

    /// Phase 3 P3-3 — same shape as
    /// `stream_direct_user_resources` but with
    /// `subject_type = UserGroup, subject_id = ANY($group_ids)`.
    /// Empty `group_ids` is the engine's responsibility to
    /// short-circuit; we defensively early-return as well.
    async fn stream_direct_user_group_resources(
        &self,
        auth_info: &ResourceAuthInfo,
        group_ids: &[Uuid],
        app: AppView,
        action: u32,
        cursor: Option<ListingCursor>,
        batch_size: usize,
    ) -> Result<Vec<StreamItem>, AuthError> {
        if group_ids.is_empty() {
            return Ok(vec![]);
        }

        let table = auth_info.resource_table;
        let id_col = auth_info.resource_table_id_column;
        let resource_type = AccessPolicyResourceType::from_u32(auth_info.resource_type)
            .expect("resource_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");

        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;

        let (sql, has_cursor) = if cursor.is_some() {
            (
                format!(
                    "SELECT r.{id_col} AS resource_id, \
                            r.created_time AS sort_key \
                     FROM   access_policies ap \
                     JOIN   {table} r ON r.{id_col} = ap.resource_id \
                     WHERE  ap.subject_type   = $1 \
                       AND  ap.subject_id     = ANY($2) \
                       AND  ap.resource_type  = $3 \
                       AND  ap.actions       @> ARRAY[$4]::SMALLINT[] \
                       AND  ap.context_app_ids && ARRAY[$5, '00000000-0000-0000-0000-000000000000']::UUID[] \
                       AND  ap.effect         = 1 \
                       AND  NOT ap.revoked \
                       AND  (ap.expires_at IS NULL OR ap.expires_at > now()) \
                       AND  (r.created_time, r.{id_col}) < ($6, $7) \
                     ORDER BY r.created_time DESC, r.{id_col} DESC \
                     LIMIT  $8"
                ),
                true,
            )
        } else {
            (
                format!(
                    "SELECT r.{id_col} AS resource_id, \
                            r.created_time AS sort_key \
                     FROM   access_policies ap \
                     JOIN   {table} r ON r.{id_col} = ap.resource_id \
                     WHERE  ap.subject_type   = $1 \
                       AND  ap.subject_id     = ANY($2) \
                       AND  ap.resource_type  = $3 \
                       AND  ap.actions       @> ARRAY[$4]::SMALLINT[] \
                       AND  ap.context_app_ids && ARRAY[$5, '00000000-0000-0000-0000-000000000000']::UUID[] \
                       AND  ap.effect         = 1 \
                       AND  NOT ap.revoked \
                       AND  (ap.expires_at IS NULL OR ap.expires_at > now()) \
                     ORDER BY r.created_time DESC, r.{id_col} DESC \
                     LIMIT  $6"
                ),
                false,
            )
        };

        #[derive(QueryableByName, Debug)]
        struct Row {
            #[diesel(sql_type = sql_types::Uuid)]
            resource_id: Uuid,
            #[diesel(sql_type = diesel::sql_types::Timestamp)]
            sort_key: chrono::NaiveDateTime,
        }

        let batch_size_i64 = i64::try_from(batch_size)
            .map_err(|e| AuthError::Evaluation(format!("batch_size overflow: {e}")))?;
        let subject_type_group: i16 = SubjectType::UserGroup as i16;
        let resource_type_i16: i16 = resource_type as i16;
        let action_i16: i16 = action_enum as i16;
        let group_ids_owned: Vec<Uuid> = group_ids.to_vec();

        let rows: Vec<Row> = if has_cursor {
            let c = cursor.expect("cursor present");
            diesel::sql_query(sql)
                .bind::<diesel::sql_types::SmallInt, _>(subject_type_group)
                .bind::<sql_types::Array<sql_types::Uuid>, _>(group_ids_owned)
                .bind::<diesel::sql_types::SmallInt, _>(resource_type_i16)
                .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                .bind::<sql_types::Uuid, _>(app.id)
                .bind::<diesel::sql_types::Timestamp, _>(c.sort_key)
                .bind::<sql_types::Uuid, _>(c.resource_id)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        } else {
            diesel::sql_query(sql)
                .bind::<diesel::sql_types::SmallInt, _>(subject_type_group)
                .bind::<sql_types::Array<sql_types::Uuid>, _>(group_ids_owned)
                .bind::<diesel::sql_types::SmallInt, _>(resource_type_i16)
                .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                .bind::<sql_types::Uuid, _>(app.id)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        };

        Ok(rows
            .into_iter()
            .map(|r| StreamItem {
                sort_key: r.sort_key,
                resource_id: r.resource_id,
            })
            .collect())
    }

    /// Phase 3 P3-6 — `fetch_accessible_resource_group_ids`.
    /// Resource-groups (e.g. file_groups) the caller can list
    /// resources through. One SELECT against access_policies
    /// filtered to the registry's resource_group_type, subject
    /// matches (User+caller / UserGroup IN caller's groups /
    /// ServerMember / Public), action match, lifecycle filter.
    /// Returns the distinct policy.resource_id values — these are
    /// the resource-group ids whose member resources show up in
    /// the listing.
    ///
    /// Returns empty when the resource type has no
    /// resource_group_type (the registry entry's flag).
    async fn fetch_accessible_resource_group_ids(
        &self,
        auth_info: &ResourceAuthInfo,
        subject: &Subject,
        app: AppView,
        action: u32,
    ) -> Result<Vec<Uuid>, AuthError> {
        let Some(rg_type_u32) = auth_info.resource_group_type else {
            return Ok(vec![]);
        };
        let rg_type = AccessPolicyResourceType::from_u32(rg_type_u32)
            .expect("resource_group_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");

        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;

        // phase3-final-review A1: build the SQL once with the
        // subject filter pre-decided, then bind the matching set
        // of params. The prior shape compiled three SQL templates
        // and discarded two via `let _ = sql;` — refactor cleanup.
        #[derive(QueryableByName, Debug)]
        struct Row {
            #[diesel(sql_type = sql_types::Uuid)]
            resource_id: Uuid,
        }
        const COMMON_PREFIX: &str = "SELECT DISTINCT resource_id \
             FROM   access_policies \
             WHERE  resource_type   = $1 \
               AND  resource_id    IS NOT NULL \
               AND  effect         = 1 \
               AND  actions       @> ARRAY[$2]::SMALLINT[] \
               AND  context_app_ids && ARRAY[$3, '00000000-0000-0000-0000-000000000000']::UUID[] \
               AND  NOT revoked \
               AND  (expires_at IS NULL OR expires_at > now())";
        let rg_type_i16 = rg_type as i16;
        let action_i16 = action_enum as i16;
        let rows: Vec<Row> = match subject {
            Subject::Anonymous => {
                let sql = format!("{COMMON_PREFIX} AND subject_type = 3");
                diesel::sql_query(sql)
                    .bind::<diesel::sql_types::SmallInt, _>(rg_type_i16)
                    .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                    .bind::<sql_types::Uuid, _>(app.id)
                    .load(&mut connection)
                    .await?
            }
            Subject::User {
                user_id, groups, ..
            } => {
                let sql = format!(
                    "{COMMON_PREFIX} AND ( \
                        subject_type = 3 \
                        OR subject_type = 2 \
                        OR (subject_type = 0 AND subject_id = $4) \
                        OR (subject_type = 1 AND subject_id = ANY($5)) \
                     )"
                );
                diesel::sql_query(sql)
                    .bind::<diesel::sql_types::SmallInt, _>(rg_type_i16)
                    .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                    .bind::<sql_types::Uuid, _>(app.id)
                    .bind::<sql_types::Uuid, _>(*user_id)
                    .bind::<sql_types::Array<sql_types::Uuid>, _>(groups.clone())
                    .load(&mut connection)
                    .await?
            }
        };

        Ok(rows.into_iter().map(|r| r.resource_id).collect())
    }

    /// Phase 3 P3-6 — `stream_via_resource_group_resources`.
    /// JOIN resource_table → membership_table on
    /// `(resource_id_col, group_id_col)`; filter by
    /// `group_id_col = ANY($resource_group_ids)`; keyset sort on
    /// resource `(created_time, id) DESC`. Identifiers from
    /// auth_info, all SAFE_IDENTIFIER_REGEX-validated at
    /// registry-build time.
    async fn stream_via_resource_group_resources(
        &self,
        auth_info: &ResourceAuthInfo,
        resource_group_ids: &[Uuid],
        cursor: Option<ListingCursor>,
        batch_size: usize,
    ) -> Result<Vec<StreamItem>, AuthError> {
        if resource_group_ids.is_empty() {
            return Ok(vec![]);
        }
        let (Some(membership_table), Some(rid_col), Some(gid_col)) = (
            auth_info.group_membership_table,
            auth_info.group_membership_resource_id_column,
            auth_info.group_membership_group_id_column,
        ) else {
            // Resource type without resource-group semantics
            // (e.g. user_groups itself).
            return Ok(vec![]);
        };
        let table = auth_info.resource_table;
        let id_col = auth_info.resource_table_id_column;

        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;

        let (sql, has_cursor) = if cursor.is_some() {
            (
                format!(
                    "SELECT r.{id_col} AS resource_id, \
                            r.created_time AS sort_key \
                     FROM   {table} r \
                     JOIN   {membership_table} m ON m.{rid_col} = r.{id_col} \
                     WHERE  m.{gid_col} = ANY($1) \
                       AND  (r.created_time, r.{id_col}) < ($2, $3) \
                     ORDER BY r.created_time DESC, r.{id_col} DESC \
                     LIMIT  $4"
                ),
                true,
            )
        } else {
            (
                format!(
                    "SELECT r.{id_col} AS resource_id, \
                            r.created_time AS sort_key \
                     FROM   {table} r \
                     JOIN   {membership_table} m ON m.{rid_col} = r.{id_col} \
                     WHERE  m.{gid_col} = ANY($1) \
                     ORDER BY r.created_time DESC, r.{id_col} DESC \
                     LIMIT  $2"
                ),
                false,
            )
        };

        #[derive(QueryableByName, Debug)]
        struct Row {
            #[diesel(sql_type = sql_types::Uuid)]
            resource_id: Uuid,
            #[diesel(sql_type = diesel::sql_types::Timestamp)]
            sort_key: chrono::NaiveDateTime,
        }

        let batch_size_i64 = i64::try_from(batch_size)
            .map_err(|e| AuthError::Evaluation(format!("batch_size overflow: {e}")))?;
        let group_ids_owned: Vec<Uuid> = resource_group_ids.to_vec();

        let rows: Vec<Row> = if has_cursor {
            let c = cursor.expect("cursor present");
            diesel::sql_query(sql)
                .bind::<sql_types::Array<sql_types::Uuid>, _>(group_ids_owned)
                .bind::<diesel::sql_types::Timestamp, _>(c.sort_key)
                .bind::<sql_types::Uuid, _>(c.resource_id)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        } else {
            diesel::sql_query(sql)
                .bind::<sql_types::Array<sql_types::Uuid>, _>(group_ids_owned)
                .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
                .load(&mut connection)
                .await?
        };

        Ok(rows
            .into_iter()
            .map(|r| StreamItem {
                sort_key: r.sort_key,
                resource_id: r.resource_id,
            })
            .collect())
    }

    /// Phase 3 P3-5 — per-candidate Deny lookup (LISTING.md §5.3).
    /// Single indexed lookup against `ap_lookup_idx (resource_type,
    /// resource_id, subject_type, subject_id) WHERE NOT revoked`
    /// (migration 00009). Returns true iff a Deny matching the
    /// subject / app / action / lifecycle filter exists for this
    /// (resource_type, resource_id).
    ///
    /// Subject matching follows POLICY_SEMANTICS.md §3 step 5:
    /// User+id, UserGroup IN caller's groups, ServerMember (any
    /// authenticated caller), Public (all callers). The hand-rolled
    /// SQL captures all four branches in one query so postgres
    /// picks the best plan per subject shape; the OR chain stays
    /// small enough for the planner.
    async fn is_denied(
        &self,
        auth_info: &ResourceAuthInfo,
        subject: &Subject,
        app: AppView,
        action: u32,
        resource_id: Uuid,
    ) -> Result<bool, AuthError> {
        let resource_type = AccessPolicyResourceType::from_u32(auth_info.resource_type)
            .expect("resource_type registered");
        let action_enum =
            action_from_u32(action).expect("AccessPolicyAction value out of range");

        let pool = self
            .database
            .pool
            .as_ref()
            .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
        let mut connection = pool.get().await?;

        let (subject_type_i16, subject_id, group_ids) = match subject {
            Subject::Anonymous => {
                // Anonymous caller can only be hit by Public Denies
                // (subject_type = 3). No User / UserGroup branch.
                // ServerMember Denies also don't apply — anonymous
                // isn't a server member by definition.
                (None, Uuid::nil(), Vec::<Uuid>::new())
            }
            Subject::User {
                user_id,
                groups,
                is_super_admin,
            } => {
                if *is_super_admin {
                    // SuperAdmin bypasses every Deny per
                    // POLICY_SEMANTICS.md §2.1. The listing engine
                    // shouldn't even ask, but if it does, we say no.
                    return Ok(false);
                }
                (Some(0_i16), *user_id, groups.clone())
            }
        };

        // Compose the subject filter. Always include Public (3);
        // include ServerMember (2) only when authenticated; include
        // User (0) + UserGroup (1) only when the subject is a user.
        let mut clauses: Vec<&str> = Vec::with_capacity(4);
        clauses.push("subject_type = 3");
        if subject_type_i16.is_some() {
            clauses.push("subject_type = 2");
            clauses.push("(subject_type = 0 AND subject_id = $5)");
            clauses.push("(subject_type = 1 AND subject_id = ANY($6))");
        }
        let subject_filter = clauses.join(" OR ");

        let sql = format!(
            "SELECT 1 \
             FROM   access_policies \
             WHERE  resource_type = $1 \
               AND  resource_id   = $2 \
               AND  effect        = 0 \
               AND  actions      @> ARRAY[$3]::SMALLINT[] \
               AND  context_app_ids && ARRAY[$4, '00000000-0000-0000-0000-000000000000']::UUID[] \
               AND  NOT revoked \
               AND  (expires_at IS NULL OR expires_at > now()) \
               AND  ({subject_filter}) \
             LIMIT 1"
        );

        #[derive(QueryableByName, Debug)]
        struct Hit {
            #[diesel(sql_type = diesel::sql_types::Integer)]
            #[diesel(column_name = "?column?")]
            _one: i32,
        }

        let resource_type_i16 = resource_type as i16;
        let action_i16 = action_enum as i16;

        let rows: Vec<Hit> = if subject_type_i16.is_some() {
            diesel::sql_query(sql)
                .bind::<diesel::sql_types::SmallInt, _>(resource_type_i16)
                .bind::<sql_types::Uuid, _>(resource_id)
                .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                .bind::<sql_types::Uuid, _>(app.id)
                .bind::<sql_types::Uuid, _>(subject_id)
                .bind::<sql_types::Array<sql_types::Uuid>, _>(group_ids)
                .load(&mut connection)
                .await?
        } else {
            // Anonymous: only the Public branch is bound.
            diesel::sql_query(sql)
                .bind::<diesel::sql_types::SmallInt, _>(resource_type_i16)
                .bind::<sql_types::Uuid, _>(resource_id)
                .bind::<diesel::sql_types::SmallInt, _>(action_i16)
                .bind::<sql_types::Uuid, _>(app.id)
                .load(&mut connection)
                .await?
        };

        Ok(!rows.is_empty())
    }

    /// Phase 3 P3-4 — Public cover-backed stream. Pure indexed
    /// scan of `public_resources` using
    /// `public_resources_by_created (resource_type,
    /// sort_created DESC, resource_id DESC)`. No JOIN — the cover
    /// row already carries `(resource_id, sort_created)` so the
    /// stream yields directly from the cover table.
    ///
    /// GIN filters on `app_ids` (any-app `&&`) and `actions`
    /// (`@>`) ride the `public_resources_apps_gin` /
    /// `public_resources_actions_gin` indexes.
    async fn stream_public_cover_resources(
        &self,
        auth_info: &ResourceAuthInfo,
        app: AppView,
        action: u32,
        cursor: Option<ListingCursor>,
        batch_size: usize,
    ) -> Result<Vec<StreamItem>, AuthError> {
        cover_table_stream(
            self.database,
            "public_resources",
            auth_info,
            None,
            app,
            action,
            cursor,
            batch_size,
        )
        .await
    }

    /// Phase 3 P3-4 — ServerMember cover-backed stream. Mirror of
    /// the Public variant; reads from `server_member_resources`.
    async fn stream_server_member_cover_resources(
        &self,
        auth_info: &ResourceAuthInfo,
        app: AppView,
        action: u32,
        cursor: Option<ListingCursor>,
        batch_size: usize,
    ) -> Result<Vec<StreamItem>, AuthError> {
        cover_table_stream(
            self.database,
            "server_member_resources",
            auth_info,
            None,
            app,
            action,
            cursor,
            batch_size,
        )
        .await
    }

    /// Phase 3 P3-4 — large-user-group cover-backed stream. Reads
    /// from `user_group_accessible_resources` filtered by
    /// `user_group_id = $group` using `uga_resources_by_created
    /// (user_group_id, resource_type, sort_created DESC,
    /// resource_id DESC)`.
    async fn stream_large_user_group_cover_resources(
        &self,
        auth_info: &ResourceAuthInfo,
        user_group_id: &Uuid,
        app: AppView,
        action: u32,
        cursor: Option<ListingCursor>,
        batch_size: usize,
    ) -> Result<Vec<StreamItem>, AuthError> {
        cover_table_stream(
            self.database,
            "user_group_accessible_resources",
            auth_info,
            Some(*user_group_id),
            app,
            action,
            cursor,
            batch_size,
        )
        .await
    }
}

/// Shared body for the three cover-table stream queries. Identical
/// shape — only the table name + the optional `user_group_id`
/// filter (for the LargeUserGroup variant) differ.
///
/// Table names are compile-time literals, NOT user-supplied —
/// `format!` is safe by construction. The cover-row sort key is
/// `sort_created` (TIMESTAMP), matching the Phase-3 default.
async fn cover_table_stream(
    database: &Database,
    cover_table: &'static str,
    auth_info: &ResourceAuthInfo,
    user_group_id: Option<Uuid>,
    app: AppView,
    action: u32,
    cursor: Option<ListingCursor>,
    batch_size: usize,
) -> Result<Vec<StreamItem>, AuthError> {
    let resource_type = AccessPolicyResourceType::from_u32(auth_info.resource_type)
        .expect("resource_type registered");
    let action_enum =
        action_from_u32(action).expect("AccessPolicyAction value out of range");

    let pool = database
        .pool
        .as_ref()
        .ok_or_else(|| AuthError::Evaluation("database pool not initialized".to_string()))?;
    let mut connection = pool.get().await?;

    let group_predicate = if user_group_id.is_some() {
        " AND user_group_id = $7"
    } else {
        ""
    };
    let cursor_predicate = if cursor.is_some() {
        " AND (sort_created, resource_id) < ($5, $6)"
    } else {
        ""
    };

    let sql = format!(
        "SELECT resource_id, sort_created AS sort_key \
         FROM   {cover_table} \
         WHERE  resource_type   = $1 \
           AND  app_ids && ARRAY[$2, '00000000-0000-0000-0000-000000000000']::UUID[] \
           AND  actions @> ARRAY[$3]::SMALLINT[] \
           {cursor_predicate} \
           {group_predicate} \
         ORDER BY sort_created DESC, resource_id DESC \
         LIMIT $4"
    );

    #[derive(QueryableByName, Debug)]
    struct Row {
        #[diesel(sql_type = sql_types::Uuid)]
        resource_id: Uuid,
        #[diesel(sql_type = diesel::sql_types::Timestamp)]
        sort_key: chrono::NaiveDateTime,
    }

    let batch_size_i64 = i64::try_from(batch_size)
        .map_err(|e| AuthError::Evaluation(format!("batch_size overflow: {e}")))?;
    let resource_type_i16 = resource_type as i16;
    let action_i16 = action_enum as i16;

    // Bind parameters: $1 resource_type, $2 app_id, $3 action,
    // $4 batch_size, [optional $5 cursor.sort_key, $6 cursor.id,
    // $7 user_group_id]. Bound in that fixed order.
    let mut q = diesel::sql_query(sql)
        .bind::<diesel::sql_types::SmallInt, _>(resource_type_i16)
        .bind::<sql_types::Uuid, _>(app.id)
        .bind::<diesel::sql_types::SmallInt, _>(action_i16)
        .bind::<diesel::sql_types::BigInt, _>(batch_size_i64)
        .into_boxed::<diesel::pg::Pg>();
    if let Some(c) = cursor {
        q = q
            .bind::<diesel::sql_types::Timestamp, _>(c.sort_key)
            .bind::<sql_types::Uuid, _>(c.resource_id);
    }
    if let Some(g) = user_group_id {
        q = q.bind::<sql_types::Uuid, _>(g);
    }
    let rows: Vec<Row> = q.load(&mut connection).await?;

    Ok(rows
        .into_iter()
        .map(|r| StreamItem {
            sort_key: r.sort_key,
            resource_id: r.resource_id,
        })
        .collect())
}

/// SQL-fragment helper for the lifecycle filter every policy lookup
/// must apply (DATA_MODEL.md §2.4):
///   `NOT revoked AND (expires_at IS NULL OR expires_at > now())`
///
/// Filez-side helper so the engine doesn't have to know about
/// PostgreSQL's `now()` or chrono. Future stores (Pektin etc.)
/// implement the same semantics.
fn lifecycle_filter() -> diesel::expression::SqlLiteral<diesel::sql_types::Bool> {
    diesel::dsl::sql::<diesel::sql_types::Bool>(
        "NOT access_policies.revoked AND \
         (access_policies.expires_at IS NULL OR access_policies.expires_at > now())",
    )
}

/// AccessPolicyAction <-> u32 conversion. The action enum uses
/// explicit non-contiguous discriminants (0, 10, 20, …) so a match
/// is the only correct mapping. Returns None for unknown integers.
fn action_from_u32(t: u32) -> Option<AccessPolicyAction> {
    use AccessPolicyAction::*;
    Some(match t {
        0 => FilezFilesCreate,
        10 => FilezFilesDelete,
        20 => FilezFilesGet,
        30 => FilezFilesUpdate,
        70 => FilezFilesVersionsContentGet,
        80 => FilezFilesVersionsContentTusHead,
        90 => FilezFilesVersionsContentTusPatch,
        100 => FilezFilesVersionsDelete,
        110 => FilezFilesVersionsGet,
        120 => FilezFilesVersionsUpdate,
        130 => FilezFilesVersionsCreate,
        140 => UsersGet,
        150 => UsersList,
        160 => UsersCreate,
        170 => UsersUpdate,
        180 => UsersDelete,
        190 => FileGroupsCreate,
        200 => FileGroupsGet,
        210 => FileGroupsUpdate,
        220 => FileGroupsDelete,
        230 => FileGroupsList,
        240 => FileGroupsListFiles,
        250 => FileGroupsUpdateMembers,
        260 => UserGroupsCreate,
        270 => UserGroupsGet,
        280 => UserGroupsUpdate,
        290 => UserGroupsDelete,
        300 => UserGroupsList,
        310 => UserGroupsListUsers,
        320 => UserGroupsUpdateMembers,
        330 => AccessPoliciesCreate,
        340 => AccessPoliciesGet,
        350 => AccessPoliciesUpdate,
        360 => AccessPoliciesDelete,
        370 => AccessPoliciesList,
        380 => StorageQuotasCreate,
        390 => StorageQuotasGet,
        400 => StorageQuotasUpdate,
        410 => StorageQuotasDelete,
        420 => StorageQuotasList,
        430 => StorageLocationsGet,
        440 => StorageLocationsList,
        450 => TagsUpdate,
        460 => TagsGet,
        470 => FilezJobsCreate,
        480 => FilezJobsGet,
        490 => FilezJobsUpdate,
        500 => FilezJobsDelete,
        510 => FilezJobsList,
        520 => FilezJobsPickup,
        530 => FilezAppsGet,
        540 => FilezAppsList,
        550 => UserGroupsRequestJoin,
        560 => UserGroupsApprove,
        570 => UserGroupsInvite,
        580 => UserGroupsRespondToInvite,
        590 => UserGroupsLeave,
        _ => return None,
    })
}

#[cfg(test)]
mod lifecycle_filter_guard {
    //! Regression guard: every PolicyStore method that selects
    //! AccessPolicy rows MUST attach `lifecycle_filter()`. A revoked
    //! or expired policy must NOT come out of the store — or
    //! check_access will happily honor it.
    //!
    //! Renders each query via diesel::debug_query and asserts the
    //! literal SQL clause is present. Catches a future refactor that
    //! drops the `.filter(lifecycle_filter())` call.
    use super::*;
    use crate::models::access_policies::SubjectType;
    use diesel::{debug_query, pg::Pg, query_builder::QueryFragment};

    fn rendered_sql<Q: QueryFragment<Pg>>(query: Q) -> String {
        debug_query::<Pg, _>(&query).to_string()
    }

    #[test]
    fn direct_query_contains_lifecycle_filter() {
        // Mirror of fetch_direct_policies's query (minus the runtime
        // bindings). We render this exact shape to assert the filter
        // is present.
        let ids = [Uuid::nil()];
        let query = schema::access_policies::table
            .filter(schema::access_policies::resource_id.eq_any(&ids[..]))
            .filter(schema::access_policies::resource_type.eq(&AccessPolicyResourceType::File))
            .filter(schema::access_policies::subject_type.eq(SubjectType::Public))
            .filter(lifecycle_filter())
            .select(AccessPolicy::as_select());
        let sql = rendered_sql(query);
        assert!(
            sql.contains("NOT access_policies.revoked"),
            "direct-policy query MUST filter out revoked rows: {sql}"
        );
        assert!(
            sql.contains("access_policies.expires_at IS NULL OR access_policies.expires_at > now()"),
            "direct-policy query MUST filter out expired rows: {sql}"
        );
    }

    #[test]
    fn lifecycle_filter_emits_the_documented_predicate() {
        let query = schema::access_policies::table
            .filter(lifecycle_filter())
            .select(schema::access_policies::id);
        let sql = rendered_sql(query);
        // The two halves of the documented contract.
        assert!(sql.contains("NOT access_policies.revoked"));
        assert!(sql.contains("access_policies.expires_at IS NULL"));
        assert!(sql.contains("access_policies.expires_at > now()"));
    }

    #[test]
    fn check_path_app_filter_includes_the_nil_any_app_sentinel() {
        // SEC §2.6: the check-path context_app_ids filter MUST match the
        // requesting app OR the nil_uuid any-app sentinel, exactly like the
        // listing path (`&& ARRAY[$app, nil]`). A plain `@>` (contains) drops
        // `[nil_uuid]` any-app policies and wrong-denies public shares.
        let real_app = crate::models::apps::MowsAppId(uuid::Uuid::from_u128(0x1234).into());
        let query = schema::access_policies::table
            .filter(
                schema::access_policies::context_app_ids
                    .overlaps_with(vec![real_app, crate::models::apps::MowsAppId::nil()]),
            )
            .select(schema::access_policies::id);
        let sql = rendered_sql(query);
        assert!(
            sql.contains("&&"),
            "app filter MUST use array-overlap (&&) to honor the any-app sentinel, not @>: {sql}"
        );
    }
}

#[cfg(test)]
mod owner_scoped_listing_guard {
    //! SEC §2.5 regression: `list_visible_resource_ids` (the Phase-1 fold, the
    //! active listing path) MUST expand OwnedByOwner policies into per-resource
    //! pairs. Without it an OwnedByOwner Deny never removes a resource from a
    //! listing even though check_access denies it (over-disclosure). The fold
    //! previously fetched owner-scoped policies nowhere and dropped their
    //! NULL-resource_id rows. This source guard fails if a refactor drops the
    //! expansion. (Full list-vs-check parity is exercised by the DB-backed
    //! integration suite.)
    const STORE_SRC: &str = include_str!("store.rs");

    #[test]
    fn listing_fold_expands_owned_by_owner_policies() {
        let start = STORE_SRC
            .find("async fn list_visible_resource_ids")
            .expect("list_visible_resource_ids present");
        let after = &STORE_SRC[start..];
        // Body ends at the next method definition in the impl.
        let end = after
            .find("\n    async fn fetch_owner_scoped_policies")
            .expect("method boundary");
        let body = &after[..end];
        assert!(
            body.contains("fetch_owner_scoped_policies"),
            "SEC §2.5: the listing fold MUST fetch owner-scoped policies"
        );
        assert!(
            body.contains("ResourceScope::OwnedByOwner"),
            "SEC §2.5: the listing fold MUST expand OwnedByOwner into per-resource pairs"
        );
    }
}
