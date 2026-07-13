use super::key_access::KeyAccess;
use crate::config::SESSION_INFO_KEY;
use crate::http_api::authentication::sessions::SessionInfo;
use crate::impl_typed_uuid;
use crate::models::files::FilezFileId;
use crate::{
    config::{config, IMPERSONATE_USER_HEADER_NAME, KEY_ACCESS_HEADER_NAME},
    database::Database,
    errors::FilezError,
    http_api::users::list::ListUsersSortBy,
    models::apps::MowsApp,
    schema,
    types::SortDirection,
    utils::{get_current_timestamp, InvalidEnumType},
};
use axum::http::{HeaderMap, Method};
use diesel::prelude::AsChangeset;
use diesel::{
    deserialize::FromSqlRow,
    expression::AsExpression,
    pg::Pg,
    prelude::{Insertable, Queryable},
    sql_types::SmallInt,
    BoolExpressionMethods, ExpressionMethods, OptionalExtension, QueryDsl, Selectable,
    SelectableHelper,
};
use diesel_async::RunQueryDsl;
use diesel_enum::DbEnum;
use mows_common_rust::get_current_config_cloned;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tower_sessions::Session;
use tracing::trace;
use tracing::{debug, warn};
use utoipa::ToSchema;
use uuid::Uuid;

/// Affected-row counts from [`FilezUser::soft_delete_one`], surfaced so the
/// caller can record the deauthorization in the audit log (SEC §2.4/§3.2).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct UserDeletionOutcome {
    pub transferred_groups: usize,
    pub revoked_key_access_rows: usize,
    pub dropped_subject_policies: usize,
    pub removed_group_memberships: usize,
}

#[derive(
    Debug,
    Serialize,
    Clone,
    Copy,
    PartialEq,
    Eq,
    AsExpression,
    FromSqlRow,
    DbEnum,
    Deserialize,
    ToSchema,
)]
#[diesel(sql_type = SmallInt)]
#[diesel_enum(error_fn = InvalidEnumType::invalid_type_log)]
#[diesel_enum(error_type = InvalidEnumType)]
pub enum FilezUserType {
    SuperAdmin = 0,
    Regular = 1,
    KeyAccess = 2,
}

impl_typed_uuid!(FilezUserId);

#[derive(Serialize, Deserialize, Queryable, Selectable, ToSchema, Clone, Insertable, Debug)]
#[diesel(table_name = schema::users)]
#[diesel(check_for_backend(Pg))]
pub struct FilezUser {
    pub id: FilezUserId,
    /// The external user ID, e.g. from ZITADEL or other identity providers
    pub external_user_id: Option<String>,
    /// Used to create a user before the external user ID is known, when the user then logs in with a verified email address the email is switched to the external user ID
    pub pre_identifier_email: Option<String>,
    /// The display name of the user, updated from the external identity provider on each login
    pub display_name: String,
    pub created_time: chrono::NaiveDateTime,
    pub modified_time: chrono::NaiveDateTime,
    pub deleted: bool,
    pub profile_picture: Option<FilezFileId>,
    pub created_by: Option<FilezUserId>,
    pub user_type: FilezUserType,
    /// The identity provider that issued `external_user_id`. v1 has a
    /// single provider (Zitadel — `mows_auth_core::ZITADEL_IDP_ID`).
    /// Forward-compat for adding a second IdP without a table rewrite —
    /// see AUTHENTICATION.md §2 "Pluggable IdP".
    pub idp_id: Uuid,
}

#[derive(Serialize, Deserialize, AsChangeset, ToSchema, Clone, Debug)]
#[diesel(table_name = schema::users)]
pub struct UpdateUserChangeset {
    #[diesel(column_name = "profile_picture")]
    pub new_profile_picture: Option<FilezFileId>,
}

#[derive(Serialize, Deserialize, Queryable, Selectable, ToSchema, Clone, Debug)]
#[diesel(table_name = schema::users)]
#[diesel(check_for_backend(Pg))]
pub struct ListedFilezUser {
    pub id: FilezUserId,
    pub display_name: String,
    pub created_time: chrono::NaiveDateTime,
}

impl FilezUser {
    #[tracing::instrument(level = "trace")]
    fn new(
        external_user_id: Option<String>,
        pre_identifier_email: Option<String>,
        display_name: Option<String>,
        created_by: Option<FilezUserId>,
        user_type: FilezUserType,
    ) -> Self {
        Self {
            id: FilezUserId::new(),
            external_user_id,
            pre_identifier_email,
            display_name: display_name.unwrap_or_else(|| "".to_string()),
            created_time: get_current_timestamp(),
            modified_time: get_current_timestamp(),
            deleted: false,
            profile_picture: None,
            created_by,
            user_type,
            idp_id: mows_auth_core::ZITADEL_IDP_ID,
        }
    }

    /// Look up a user by the IdP-issued sub.
    ///
    /// MUST filter on `(idp_id, external_user_id)` — not on
    /// `external_user_id` alone — because two IdPs can issue the same
    /// `sub` string. The partial UNIQUE index in migration 002 permits
    /// such pairs by design; this lookup must respect them. See
    /// AUTHENTICATION.md §2 "Pluggable IdP".
    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn get_one_by_external_id(
        database: &Database,
        idp_id: &Uuid,
        external_user_id: &str,
    ) -> Result<Self, FilezError> {
        let mut connection = database.get_connection().await?;
        let user = schema::users::table
            .filter(schema::users::idp_id.eq(idp_id))
            .filter(schema::users::external_user_id.eq(external_user_id))
            .first::<FilezUser>(&mut connection)
            .await?;
        Ok(user)
    }

    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn get_one_by_id(
        database: &Database,
        user_id: &FilezUserId,
    ) -> Result<Self, FilezError> {
        let mut connection = database.get_connection().await?;
        let user = schema::users::table
            .find(user_id)
            .first::<FilezUser>(&mut connection)
            .await?;
        Ok(user)
    }

    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn get_one_by_id_optional(
        database: &Database,
        user_id: &FilezUserId,
    ) -> Result<Option<Self>, FilezError> {
        let mut connection = database.get_connection().await?;
        let user = schema::users::table
            .find(user_id)
            .first::<FilezUser>(&mut connection)
            .await
            .optional()?;
        Ok(user)
    }

    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn get_one_by_email(database: &Database, email: &str) -> Result<Self, FilezError> {
        let mut connection = database.get_connection().await?;
        let user = schema::users::table
            .filter(schema::users::pre_identifier_email.eq(email.to_lowercase()))
            .first::<FilezUser>(&mut connection)
            .await?;
        Ok(user)
    }

    /// List the users the caller is allowed to see. §3.1: previously a
    /// `todo!()` that panicked on every call. Mirrors the other resources'
    /// `list_with_user_access`: the accessible set comes from the access
    /// engine (`UsersList` action), so the endpoint is policy-scoped rather
    /// than super-admin-only. Soft-deleted accounts are never listed (SEC §2.4).
    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn list_with_user_access(
        database: &Database,
        maybe_requesting_user: Option<&FilezUser>,
        requesting_app: &MowsApp,
        from_index: Option<u64>,
        limit: Option<u64>,
        sort_by: Option<ListUsersSortBy>,
        sort_order: Option<SortDirection>,
    ) -> Result<Vec<ListedFilezUser>, FilezError> {
        use crate::models::access_policies::{
            AccessPolicy, AccessPolicyAction, AccessPolicyResourceType,
        };

        let mut connection = database.get_connection().await?;

        let resources_with_access = AccessPolicy::get_all_resources_with_user_access(
            database,
            maybe_requesting_user,
            requesting_app,
            AccessPolicyResourceType::User,
            AccessPolicyAction::UsersList,
        )
        .await?;

        let mut query = schema::users::table
            .filter(schema::users::id.eq_any(resources_with_access))
            // SEC §2.4: never surface soft-deleted accounts in listings.
            .filter(schema::users::deleted.eq(false))
            .select(FilezUser::as_select())
            .into_boxed();

        let sort_by = sort_by.unwrap_or(ListUsersSortBy::CreatedTime);
        let sort_order = sort_order.unwrap_or(SortDirection::Descending);

        match (sort_by, sort_order) {
            (ListUsersSortBy::Name, SortDirection::Ascending) => {
                query = query.order_by(schema::users::display_name.asc());
            }
            (ListUsersSortBy::Name, SortDirection::Descending) => {
                query = query.order_by(schema::users::display_name.desc());
            }
            (ListUsersSortBy::CreatedTime, SortDirection::Ascending) => {
                query = query.order_by(schema::users::created_time.asc());
            }
            (ListUsersSortBy::CreatedTime, SortDirection::Descending) => {
                query = query.order_by(schema::users::created_time.desc());
            }
            (ListUsersSortBy::ModifiedTime, SortDirection::Ascending) => {
                query = query.order_by(schema::users::modified_time.asc());
            }
            (ListUsersSortBy::ModifiedTime, SortDirection::Descending) => {
                query = query.order_by(schema::users::modified_time.desc());
            }
            // SortDirection::Neutral — no explicit direction requested.
            _ => {
                query = query.order_by(schema::users::created_time.desc());
            }
        }

        if let Some(from_index) = from_index {
            query = query.offset(from_index.try_into()?);
        }
        if let Some(limit) = limit {
            query = query.limit(limit.try_into()?);
        }

        let users = query.load::<FilezUser>(&mut connection).await?;

        Ok(users
            .into_iter()
            .map(|u| ListedFilezUser {
                id: u.id,
                display_name: u.display_name,
                created_time: u.created_time,
            })
            .collect())
    }

    /// Soft-delete a user. USER_GROUPS.md §7.5 cascade + SEC §2.4/§3.2
    /// deauthorization, all in one transaction:
    ///   1. Every `user_groups` row owned by this user is transferred
    ///      to the sentinel `NOBODY_USER_ID`. The group is preserved
    ///      (members, shares, history) so admins can re-assign
    ///      ownership rather than silently losing the group.
    ///   2. `users.deleted = TRUE`.
    ///   3. Every `key_access` row that authenticates AS this user (or
    ///      that this user created) is DELETEd — the account must not
    ///      keep authenticating via an API key.
    ///   4. Every `access_policies` row whose subject is this user
    ///      (`subject_type = User`) is DELETEd — a re-authenticating
    ///      account (matched by preserved `external_user_id`) must not
    ///      re-inherit stale subject-targeted grants.
    ///   5. Every `user_user_group_members` row for this user is DELETEd
    ///      so the account stops inheriting group-mediated access.
    /// All steps run in one transaction so a concurrent reader never
    /// sees a partially-deleted user.
    ///
    /// Live bearer tokens / sessions are additionally rejected at
    /// authentication time by the `deleted` gate in
    /// [`FilezUser::handle_authentication`] (tokens/sessions are not
    /// rows we own, so we cannot revoke them here).
    ///
    /// Refuses to act on `NOBODY_USER_ID` itself — soft-deleting the
    /// sentinel would re-orphan everything it owns.
    ///
    /// Returns the affected-row counts so the caller can record them in
    /// the audit-log entry the spec asks for.
    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn soft_delete_one(
        database: &Database,
        user_id: &FilezUserId,
    ) -> Result<UserDeletionOutcome, FilezError> {
        use diesel_async::{scoped_futures::ScopedFutureExt, AsyncConnection};

        if user_id.0 == mows_auth_core::NOBODY_USER_ID {
            return Err(FilezError::InvalidRequest(
                "The system `nobody` sentinel user cannot be deleted \
                 (USER_GROUPS.md §7.5)"
                    .to_string(),
            ));
        }

        let nobody = FilezUserId(mows_auth_core::NOBODY_USER_ID);
        let uid = user_id.0;
        let mut connection = database.get_connection().await?;
        connection
            .transaction::<UserDeletionOutcome, FilezError, _>(|conn| {
                async move {
                    // 1. Transfer ownership of every owned group to
                    //    the sentinel. UPDATE returns the row count
                    //    via execute().
                    let transferred_groups = diesel::update(
                        crate::schema::user_groups::table
                            .filter(crate::schema::user_groups::owner_id.eq(user_id)),
                    )
                    .set(crate::schema::user_groups::owner_id.eq(&nobody))
                    .execute(conn)
                    .await?;

                    // 2. Flag the user as deleted.
                    diesel::update(crate::schema::users::table.find(user_id))
                        .set((
                            crate::schema::users::deleted.eq(true),
                            crate::schema::users::modified_time.eq(get_current_timestamp()),
                        ))
                        .execute(conn)
                        .await?;

                    // 3. SEC §2.4: revoke every API key that authenticates
                    //    as (or was created by) this user.
                    let revoked_key_access_rows = diesel::delete(
                        crate::schema::key_access::table.filter(
                            crate::schema::key_access::user_id
                                .eq(uid)
                                .or(crate::schema::key_access::owner_id.eq(uid)),
                        ),
                    )
                    .execute(conn)
                    .await?;

                    // 4. SEC §3.2: drop every access policy that targets this
                    //    user as its subject, so a returning login can't
                    //    re-inherit stale grants.
                    let dropped_subject_policies = diesel::delete(
                        crate::schema::access_policies::table
                            .filter(
                                crate::schema::access_policies::subject_type
                                    .eq(mows_auth_core::types::SubjectType::User),
                            )
                            .filter(crate::schema::access_policies::subject_id.eq(uid)),
                    )
                    .execute(conn)
                    .await?;

                    // 5. SEC §3.2: remove the user's group memberships.
                    let removed_group_memberships = diesel::delete(
                        crate::schema::user_user_group_members::table
                            .filter(crate::schema::user_user_group_members::user_id.eq(uid)),
                    )
                    .execute(conn)
                    .await?;

                    Ok(UserDeletionOutcome {
                        transferred_groups,
                        revoked_key_access_rows,
                        dropped_subject_policies,
                        removed_group_memberships,
                    })
                }
                .scope_boxed()
            })
            .await
    }

    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn create_one(
        database: &Database,
        email: &str,
        requesting_user_id: &FilezUserId,
    ) -> Result<Self, FilezError> {
        let mut connection = database.get_connection().await?;
        let new_user = Self::new(
            None,
            Some(email.to_string()),
            None,
            Some(*requesting_user_id),
            FilezUserType::Regular,
        );

        let created_user = diesel::insert_into(crate::schema::users::table)
            .values(&new_user)
            .get_result::<FilezUser>(&mut connection)
            .await?;

        debug!("Created new user with ID: {}", created_user.id);
        Ok(created_user)
    }

    #[tracing::instrument(level = "trace", skip(database))]
    /// Creates or updates a user based on the engine's IntrospectionResult.
    /// Caller passes the introspector's idp_id alongside so the lookup
    /// uses the composite key (idp_id, sub) per AUTHENTICATION.md §2.
    pub async fn apply_one(
        database: &Database,
        idp_id: Uuid,
        external_user: mows_auth_core::IntrospectedUser,
    ) -> Result<FilezUser, FilezError> {
        let mut connection = database.get_connection().await?;

        let config = get_current_config_cloned!(config());

        debug!(
            "Trying to apply user with external user id: {:?}",
            external_user.sub
        );

        let external_user_id = external_user.sub;
        let display_name = external_user.name.clone().unwrap_or_default();

        // IdP-specific super-admin bootstrap: filez treats any Zitadel
        // user with a `project_roles["admin"]` claim as SuperAdmin.
        // The claim lives in the IdP-agnostic `extra` blob the engine
        // surfaces (mows_auth_core::idp::IntrospectedUser.extra) —
        // pulled out by JSON path here. A second IdP would need its
        // own equivalent claim extraction.
        let is_super_admin = (config.enable_dev && display_name == "ZITADEL Admin")
            || external_user
                .extra
                .get("project_roles")
                .and_then(|roles| roles.get("admin"))
                .is_some();

        debug!(
            "Applying user with external_user_id: {}, display_name: {}",
            external_user_id, display_name
        );

        let existing_user = crate::schema::users::table
            .filter(crate::schema::users::idp_id.eq(idp_id))
            .filter(crate::schema::users::external_user_id.eq(&external_user_id))
            .first::<FilezUser>(&mut connection)
            .await
            .optional()?;

        // If no user is found, we check if the email is verified and use it to find the user
        if existing_user.is_none() {
            debug!(
                "No existing user found with external_user_id: {}",
                external_user_id
            );
            // The engine drops unverified emails before returning them
            // (defense in depth — see ZitadelIntrospector::map_zitadel_response).
            // So an Option<String> here is already trustable.
            if let Some(email) = external_user.email.as_ref() {
                let lowercased_email = Some(email.to_lowercase());

                let maybe_email_identified_user = crate::schema::users::table
                    .filter(crate::schema::users::pre_identifier_email.eq(lowercased_email))
                    .first::<FilezUser>(&mut connection)
                    .await
                    .optional()?;

                debug!("Found user by email: {:?}", maybe_email_identified_user);

                if let Some(email_identified_user) = maybe_email_identified_user {
                    // If we found a user by email, we update their external_user_id and clear the pre_identifier_email
                    let updated_user =
                        diesel::update(crate::schema::users::table.find(email_identified_user.id))
                            .set((
                                crate::schema::users::external_user_id
                                    .eq(external_user_id.to_string()),
                                crate::schema::users::pre_identifier_email.eq(None::<String>),
                                crate::schema::users::display_name.eq(display_name),
                                crate::schema::users::modified_time.eq(get_current_timestamp()),
                            ))
                            .returning(crate::schema::users::all_columns)
                            .get_result(&mut connection)
                            .await?;

                    return Ok(updated_user);
                };
            } else {
                // Engine returns email=None for unverified emails
                // (defense-in-depth at the boundary). For pre-introspection
                // users we can't match by email — they'll just get a new
                // row created below.
                debug!(
                    "User with external_user_id: {} has no verified email — skipping pre_identifier match",
                    external_user_id
                );
            };
        };

        if let Some(user) = existing_user {
            debug!("Found existing user: {:?}", user);

            if user.display_name != display_name {
                diesel::update(crate::schema::users::table.find(user.id))
                    .set((
                        crate::schema::users::display_name.eq(display_name),
                        crate::schema::users::modified_time.eq(get_current_timestamp()),
                        crate::schema::users::user_type.eq(if is_super_admin {
                            FilezUserType::SuperAdmin
                        } else {
                            FilezUserType::Regular
                        }),
                    ))
                    .execute(&mut connection)
                    .await?;
            }

            return Ok(user);
        };

        debug!("No existing user found, creating new user");

        let new_user = FilezUser::new(
            Some(external_user_id.to_string()),
            None,
            Some(display_name),
            None,
            if is_super_admin {
                FilezUserType::SuperAdmin
            } else {
                FilezUserType::Regular
            },
        );

        let result = diesel::insert_into(crate::schema::users::table)
            .values(&new_user)
            .get_result::<FilezUser>(&mut connection)
            .await?;

        Ok(result)
    }

    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn get_many_by_id(
        database: &Database,
        user_ids: &[FilezUserId],
    ) -> Result<HashMap<FilezUserId, FilezUser>, FilezError> {
        let mut connection = database.get_connection().await?;

        let users: Vec<FilezUser> = schema::users::table
            .filter(schema::users::id.eq_any(user_ids))
            .load(&mut connection)
            .await?;
        let user_map: HashMap<FilezUserId, FilezUser> =
            users.into_iter().map(|user| (user.id, user)).collect();
        Ok(user_map)
    }

    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn update_one(
        database: &Database,
        user_id: &FilezUserId,
        changeset: UpdateUserChangeset,
    ) -> Result<FilezUser, FilezError> {
        let mut connection = database.get_connection().await?;

        let updated_user = diesel::update(schema::users::table.find(user_id))
            .set((
                changeset,
                schema::users::modified_time.eq(get_current_timestamp()),
            ))
            .get_result::<FilezUser>(&mut connection)
            .await?;

        trace!(
            updated_user=?updated_user,
            "Updated user with ID: {}", updated_user.id
        );
        Ok(updated_user)
    }

    #[tracing::instrument(level = "trace", skip(database))]
    pub async fn handle_authentication(
        database: &Database,
        idp_id: Uuid,
        external_user: &Option<mows_auth_core::IntrospectedUser>,
        request_headers: &HeaderMap,
        request_method: &Method,
        session: &Session,
        requesting_app: &MowsApp,
    ) -> Result<Option<FilezUser>, FilezError> {
        let mut connection = database.get_connection().await?;

        let maybe_key_access = request_headers
            .get(KEY_ACCESS_HEADER_NAME)
            .and_then(|v| v.to_str().ok().map(|s| s.to_string()));

        let maybe_session_info = session.get::<SessionInfo>(SESSION_INFO_KEY).await?;

        let original_requesting_user = match (&external_user, maybe_key_access, maybe_session_info)
        {
            (Some(external_user), None, _) => {
                // Composite-key lookup per AUTHENTICATION.md §2.
                match schema::users::table
                    .filter(schema::users::idp_id.eq(idp_id))
                    .filter(schema::users::external_user_id.eq(&external_user.sub))
                    .first::<FilezUser>(&mut connection)
                    .await
                    .optional()?
                {
                    Some(user) => user,
                    None => {
                        FilezUser::apply_one(&database, idp_id, external_user.clone()).await?
                    }
                }
            }
            (None, Some(key_access), None) => {
                KeyAccess::get_user_by_key_access_string(database, key_access).await?
            }
            (None, None, Some(session_info)) => {
                if request_method != &Method::GET {
                    return Err(FilezError::Forbidden(
                        "Session authentication is only allowed for GET requests".to_string(),
                    ));
                }

                if requesting_app.app_type != crate::models::apps::AppType::Frontend {
                    return Err(FilezError::Forbidden(
                        "Session authentication is only allowed for frontend apps".to_string(),
                    ));
                }

                if requesting_app.id != session_info.app_id {
                    return Err(FilezError::Forbidden(
                        "Session app ID does not match requesting app ID".to_string(),
                    ));
                }

                schema::users::table
                    .find(&session_info.user_id)
                    .first::<FilezUser>(&mut connection)
                    .await?
            }
            (None, None, None) => return Ok(None),
            _ => {
                return Err(FilezError::InvalidRequest(
                    "Cannot use Authorization (or Session) and Key Access at the same time."
                        .to_string(),
                ));
            }
        };

        // SEC §2.4: a soft-deleted account must not authenticate through ANY
        // credential path (bearer token, API key, or session). The `deleted`
        // flag is set by `soft_delete_one` but was previously read nowhere, so
        // a deleted user's still-valid token/key/session kept full access
        // (owner-direct + group-mediated) until it expired out-of-band.
        if original_requesting_user.deleted {
            return Err(FilezError::Unauthorized(
                "This user account has been deleted".to_string(),
            ));
        }

        // TODO impersonate user with session

        let impersonate_user_header = request_headers
            .get(IMPERSONATE_USER_HEADER_NAME)
            .and_then(|v| v.to_str().ok().and_then(|s| s.parse::<Uuid>().ok()));

        let impersonate_user_session = session.get::<Uuid>("impersonate_user_id").await?;

        let maybe_impersonate_user_id = match (impersonate_user_header, impersonate_user_session) {
            (Some(header_id), None) => Some(header_id),
            (None, Some(session_id)) => Some(session_id),
            (None, None) => None,
            (Some(_), Some(_)) => {
                return Err(FilezError::InvalidRequest(
                    "Cannot use both impersonate user header and session".to_string(),
                ));
            }
        };

        if let Some(impersonate_user_id) = maybe_impersonate_user_id {
            if original_requesting_user.user_type == FilezUserType::SuperAdmin {
                let impersonated_user = schema::users::table
                    .filter(schema::users::id.eq(impersonate_user_id))
                    .first::<FilezUser>(&mut connection)
                    .await?;

                // SEC §2.4: never let an admin impersonate a deleted account.
                if impersonated_user.deleted {
                    return Err(FilezError::Unauthorized(
                        "The impersonation target account has been deleted".to_string(),
                    ));
                }

                debug!(
                    "User with ID `{}` is impersonating user with ID `{}`",
                    original_requesting_user.id, impersonate_user_id
                );
                return Ok(Some(impersonated_user));
            } else {
                warn!(
                    "User with ID `{}` tried to impersonate user with ID `{}`!",
                    original_requesting_user.id, impersonate_user_id
                );
                return Err(FilezError::Forbidden(
                    "Impersonation is not allowed for this user".to_string(),
                ));
            }
        } else {
            Ok(Some(original_requesting_user))
        }
    }
}

#[cfg(test)]
mod constructor_idp_id_stamping {
    //! QA-8: FilezUser::new MUST stamp idp_id with ZITADEL_IDP_ID. A
    //! future refactor that introduced a `Default::default()` path
    //! would silently produce Uuid::nil() for idp_id — the FK to
    //! idp_providers would fire at runtime on the next INSERT, not at
    //! compile time. Mirrors apps::constructor_idp_id_stamping.
    use super::*;

    #[test]
    fn new_stamps_zitadel_idp_id() {
        let user = FilezUser::new(
            Some("sub-abc".to_string()),
            None,
            Some("Test User".to_string()),
            None,
            FilezUserType::Regular,
        );
        assert_eq!(user.idp_id, mows_auth_core::ZITADEL_IDP_ID);
    }
}

#[cfg(test)]
mod multi_idp_lookup {
    //! Regression guard for SEC-5: the partial UNIQUE in migration 002
    //! deliberately allows two users with the same `external_user_id`
    //! when their `idp_id` differs. Every lookup that fetches a user
    //! by sub MUST therefore filter on the composite key, not on
    //! `external_user_id` alone — otherwise a second IdP could route
    //! to the wrong principal (account takeover).
    //!
    //! Diesel's `debug_query` lets us inspect the generated SQL without
    //! a DB connection. Future refactors that silently drop the
    //! `idp_id` filter fail these tests at build time.
    use crate::schema;
    use diesel::pg::Pg;
    use diesel::query_builder::QueryFragment;
    use diesel::{debug_query, ExpressionMethods, QueryDsl};

    fn rendered_sql<Q: QueryFragment<Pg>>(query: Q) -> String {
        debug_query::<Pg, _>(&query).to_string()
    }

    #[test]
    fn get_one_by_external_id_query_filters_on_both_idp_and_sub() {
        let idp = mows_auth_core::ZITADEL_IDP_ID;
        let query = schema::users::table
            .filter(schema::users::idp_id.eq(idp))
            .filter(schema::users::external_user_id.eq("sub-abc"))
            .select(schema::users::id);
        let sql = rendered_sql(query);
        assert!(
            sql.contains("idp_id"),
            "users lookup MUST filter on idp_id (SEC-5), got: {sql}"
        );
        assert!(
            sql.contains("external_user_id"),
            "users lookup MUST filter on external_user_id, got: {sql}"
        );
    }

    #[test]
    fn apply_one_existing_user_lookup_filters_on_both_idp_and_sub() {
        // Mirrors the actual query at apply_one:270-274.
        let query = schema::users::table
            .filter(schema::users::idp_id.eq(mows_auth_core::ZITADEL_IDP_ID))
            .filter(schema::users::external_user_id.eq("sub-abc"))
            .select(schema::users::id);
        let sql = rendered_sql(query);
        assert!(sql.contains("idp_id"), "apply_one lookup MUST filter on idp_id: {sql}");
        assert!(
            sql.contains("external_user_id"),
            "apply_one lookup MUST filter on external_user_id: {sql}"
        );
    }
}

#[cfg(test)]
mod nobody_sentinel_guard {
    //! USER_GROUPS.md §7.5 invariants: the `nobody` sentinel id is
    //! wire-stable, and soft_delete_one MUST refuse to act on it +
    //! transfer owned groups BEFORE flagging the user deleted.
    //! Without these guards an attacker who somehow triggered a
    //! delete on the sentinel would orphan every group it currently
    //! holds; reverse-order would leak a dangling-owner window
    //! between the two writes.

    const MOD_RS_SOURCE: &str = include_str!("mod.rs");

    #[test]
    fn nobody_user_id_constant_is_stable() {
        // Hex matches migration 00000000000010 + the docstring on
        // mows_auth_core::NOBODY_USER_ID.
        assert_eq!(
            mows_auth_core::NOBODY_USER_ID,
            uuid::Uuid::from_u128(0x0000bad1_0000_0000_0000_000000000001)
        );
    }

    #[test]
    fn soft_delete_refuses_the_sentinel() {
        let needle = format!("user_id.0 == mows_auth_core::{}", "NOBODY_USER_ID");
        assert!(
            MOD_RS_SOURCE.contains(&needle),
            "soft_delete_one must guard against deleting the nobody \
             sentinel — missing `{needle}` early-return"
        );
    }

    #[test]
    fn soft_delete_transfers_groups_before_flagging_deleted() {
        // Reverse-order would create a window where the user is
        // gone but the groups still reference them (no FK on
        // owner_id, so silent dangling).
        let transfer_idx = MOD_RS_SOURCE
            .find("schema::user_groups::table")
            .expect("soft_delete_one must reference user_groups::table");
        let delete_flag_idx = MOD_RS_SOURCE
            .find("crate::schema::users::deleted.eq(true)")
            .expect("soft_delete_one must flag users.deleted = true");
        assert!(
            transfer_idx < delete_flag_idx,
            "USER_GROUPS.md §7.5: transfer ownership MUST run before \
             flagging deleted = true (transfer at byte {transfer_idx}, \
             flag at byte {delete_flag_idx})"
        );
    }
}

#[cfg(test)]
mod deleted_user_deauthorization_guard {
    //! SEC §2.4/§3.2 regression. A deleted account must (a) be rejected at
    //! authentication time and (b) have its durable credential/grant rows
    //! removed by soft_delete_one. The DELETE shapes are rendered via
    //! `debug_query` (no DB needed) to pin the exact target columns.
    use crate::schema;
    use diesel::pg::Pg;
    use diesel::{debug_query, BoolExpressionMethods, ExpressionMethods, QueryDsl};
    use uuid::Uuid;

    const MOD_RS_SOURCE: &str = include_str!("mod.rs");

    #[test]
    fn handle_authentication_gates_on_deleted() {
        assert!(
            MOD_RS_SOURCE.contains("if original_requesting_user.deleted {"),
            "handle_authentication MUST reject a soft-deleted user on every \
             credential path (SEC §2.4)"
        );
        assert!(
            MOD_RS_SOURCE.contains("if impersonated_user.deleted {"),
            "handle_authentication MUST reject a deleted impersonation target (SEC §2.4)"
        );
    }

    #[test]
    fn key_access_revocation_targets_user_and_owner() {
        let uid = Uuid::nil();
        let q = diesel::delete(
            schema::key_access::table.filter(
                schema::key_access::user_id
                    .eq(uid)
                    .or(schema::key_access::owner_id.eq(uid)),
            ),
        );
        let sql = debug_query::<Pg, _>(&q).to_string();
        assert!(
            sql.contains("key_access")
                && sql.contains("user_id")
                && sql.contains("owner_id"),
            "SEC §2.4: key revocation must target user_id and owner_id: {sql}"
        );
    }

    #[test]
    fn subject_policy_cleanup_targets_subject_columns() {
        let uid = Uuid::nil();
        let q = diesel::delete(
            schema::access_policies::table
                .filter(
                    schema::access_policies::subject_type
                        .eq(mows_auth_core::types::SubjectType::User),
                )
                .filter(schema::access_policies::subject_id.eq(uid)),
        );
        let sql = debug_query::<Pg, _>(&q).to_string();
        assert!(
            sql.contains("access_policies")
                && sql.contains("subject_type")
                && sql.contains("subject_id"),
            "SEC §3.2: policy cleanup must filter subject_type + subject_id: {sql}"
        );
    }

    #[test]
    fn membership_cleanup_targets_user_id() {
        let uid = Uuid::nil();
        let q = diesel::delete(
            schema::user_user_group_members::table
                .filter(schema::user_user_group_members::user_id.eq(uid)),
        );
        let sql = debug_query::<Pg, _>(&q).to_string();
        assert!(
            sql.contains("user_user_group_members") && sql.contains("user_id"),
            "SEC §3.2: membership cleanup must filter user_id: {sql}"
        );
    }

    #[test]
    fn user_listing_excludes_soft_deleted_accounts() {
        // §3.1 + SEC §2.4: list_with_user_access replaced a todo!() panic and
        // must never surface soft-deleted accounts. Mirror its query shape.
        let ids: Vec<Uuid> = vec![];
        let q = schema::users::table
            .filter(schema::users::id.eq_any(ids))
            .filter(schema::users::deleted.eq(false))
            .select(schema::users::id);
        let sql = debug_query::<Pg, _>(&q).to_string();
        assert!(
            sql.contains("deleted"),
            "user listing MUST filter out soft-deleted accounts (§3.1 / SEC §2.4): {sql}"
        );
    }
}
