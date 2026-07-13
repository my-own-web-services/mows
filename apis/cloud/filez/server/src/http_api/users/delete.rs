use crate::errors::AuthResultExt;

use crate::validation::Json;
use crate::{
    errors::FilezError,
    http_api::authentication::middleware::AuthenticationInformation,
    models::{
        access_policies::{AccessPolicy, AccessPolicyAction, AccessPolicyResourceType},
        audit_log::{AuditEvent, AuditLog},
        users::{FilezUser, FilezUserId},
    },
    state::ServerState,
    types::{ApiResponse, ApiResponseStatus, EmptyApiResponse},
    with_timing,
};
use axum::{extract::State, Extension};
use serde::{Deserialize, Serialize};
use serde_valid::Validate;
use utoipa::ToSchema;

#[utoipa::path(
    post,
    path = "/api/users/delete",
    description = "Delete a user from the database",
    request_body = DeleteUserRequestBody,
    responses(
        (
            status = 200,
            description = "Deleted the User",
            body = ApiResponse<EmptyApiResponse>
        ),
        (
            status = 500,
            description = "Internal server error",
            body = ApiResponse<EmptyApiResponse>
        ),
    )
)]
#[tracing::instrument(skip(database, timing), level = "trace")]
pub async fn delete_user(
    Extension(authentication_information): Extension<AuthenticationInformation>,
    State(ServerState { database, .. }): State<ServerState>,
    Extension(timing): Extension<axum_server_timing::ServerTimingExtension>,
    Json(request_body): Json<DeleteUserRequestBody>,
) -> Result<Json<ApiResponse<EmptyApiResponse>>, FilezError> {
    let user_id = match request_body.delete_user_method {
        DeleteUserMethod::ById(id) => id,
        DeleteUserMethod::ByExternalId(external_id) => {
            // v1 has a single IdP (Zitadel). When a second IdP lands, this
            // call site must accept an `idp_id` parameter from the request
            // body — see AUTHENTICATION.md §2. Until then the sentinel is
            // the only valid value.
            FilezUser::get_one_by_external_id(
                &database,
                &mows_auth_core::ZITADEL_IDP_ID,
                &external_id,
            )
            .await?
            .id
        }
        DeleteUserMethod::ByEmail(email) => {
            FilezUser::get_one_by_email(&database, &email).await?.id
        }
    };

    // USER_GROUPS.md §7.5 + phase4-review MIN-8: reject the
    // sentinel user BEFORE the auth check. Even an admin with
    // UsersDelete cannot soft-delete `nobody` — doing so would
    // re-orphan every group it currently holds.
    if user_id.0 == mows_auth_core::NOBODY_USER_ID {
        return Err(FilezError::InvalidRequest(
            "The system `nobody` sentinel user cannot be deleted \
             (USER_GROUPS.md §7.5)"
                .to_string(),
        ));
    }

    with_timing!(
        AccessPolicy::check(
            &database,
            &authentication_information,
            AccessPolicyResourceType::User,
            Some(&[user_id.into()]),
            AccessPolicyAction::UsersDelete,
        )
        .await?
        .verify()?,
        "Database operation to check access control",
        timing
    );
    let deletion_outcome = with_timing!(
        FilezUser::soft_delete_one(&database, &user_id).await?,
        "Database operation to delete user (with §7.5 ownership transfer)",
        timing
    );
    let transferred_groups = deletion_outcome.transferred_groups;

    // SEC §2.4/§3.2: record the deauthorization side effects so the audit
    // trail shows the account was fully cut off, not just flagged.
    tracing::info!(
        user_id = %user_id,
        revoked_key_access_rows = deletion_outcome.revoked_key_access_rows,
        dropped_subject_policies = deletion_outcome.dropped_subject_policies,
        removed_group_memberships = deletion_outcome.removed_group_memberships,
        "User soft-deleted and deauthorized (keys revoked, subject-targeted policies dropped, memberships removed)"
    );

    if transferred_groups > 0 {
        // Durable audit row per USER_GROUPS.md §7.5 ("a notification
        // is emitted to server admins; they can transfer the group
        // manually"). resource_type is User (the deleted user); the
        // admin UI's "what changed about this user" query lands on
        // it via the `audit_log_by_resource` index. Phase 7 admin
        // UI subscribes to the audit_log via a separate feed.
        // phase4-review MAJ-7 — replaces the prior tracing::info!.
        with_timing!(
            AuditLog::insert(
                &database,
                AuditEvent::UserGroupOwnerTransferredToNobody {
                    transferred_groups,
                },
                authentication_information.requesting_user.as_ref().map(|u| &u.id),
                AccessPolicyResourceType::User,
                Some(user_id.into()),
            )
            .await?,
            "Audit-log insert (USER_GROUPS.md §7.5)",
            timing
        );
        // Keep the tracing line for live-ops visibility — it doesn't
        // replace the durable audit row, just complements it.
        tracing::info!(
            user_id = %user_id,
            transferred_groups,
            "USER_GROUPS.md §7.5: transferred group ownership to system `nobody` sentinel — admin should re-assign",
        );
    }

    Ok(Json(ApiResponse {
        status: ApiResponseStatus::Success {},
        message: if transferred_groups > 0 {
            format!(
                "User deleted successfully ({} group(s) transferred to system `nobody`; \
                 admin should re-assign)",
                transferred_groups
            )
        } else {
            "User deleted successfully".to_string()
        },
        data: None,
    }))
}
#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub struct DeleteUserRequestBody {
    pub delete_user_method: DeleteUserMethod,
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub enum DeleteUserMethod {
    ById(FilezUserId),
    ByExternalId(String),
    ByEmail(String),
}
