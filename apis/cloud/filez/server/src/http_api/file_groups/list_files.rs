use crate::errors::AuthResultExt;

use crate::validation::Json;
use axum::{extract::State, Extension};
use serde::{Deserialize, Serialize};
use serde_valid::Validate;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    errors::FilezError,
    http_api::authentication::middleware::AuthenticationInformation,
    models::{
        access_policies::{AccessPolicy, AccessPolicyAction, AccessPolicyResourceType},
        file_groups::{FileGroup, FileGroupId},
        files::FilezFile,
    },
    state::ServerState,
    types::{ApiResponse, ApiResponseStatus, EmptyApiResponse, SortDirection},
    with_timing,
};

#[utoipa::path(
    post,
    path = "/api/file_groups/list_files",
    request_body = ListFilesRequestBody,
    description = "Lists files in a file group",
    responses(
        (
            status = 200,
            description = "Listed the files",
            body = ApiResponse<ListFilesResponseBody>
        ),
        (
            status = 500,
            description = "Internal server error",
            body = ApiResponse<EmptyApiResponse>
        ),
    )
)]
#[tracing::instrument(skip(database, timing), level = "trace")]
pub async fn list_files_in_file_group(
    Extension(authentication_information): Extension<AuthenticationInformation>,
    State(ServerState { database, .. }): State<ServerState>,
    Extension(timing): Extension<axum_server_timing::ServerTimingExtension>,
    Json(request_body): Json<ListFilesRequestBody>,
) -> Result<Json<ApiResponse<ListFilesResponseBody>>, FilezError> {
    with_timing!(
        AccessPolicy::check(
            &database,
            &authentication_information,
            AccessPolicyResourceType::FileGroup,
            Some(&vec![request_body.file_group_id.into()]),
            AccessPolicyAction::FileGroupsListFiles,
        )
        .await?
        .verify()?,
        "Database operation to check access control",
        timing
    );

    let file_group_item_count_query =
        FileGroup::get_file_count(&database, &request_body.file_group_id);

    // PERF §4.1/§4.2: the DEFAULT sort (created_time DESC) takes the keyset
    // fast path — O(page_size) seeks past the cursor instead of O(offset)
    // OFFSET scans over the 10M-row files join. Explicit sorts (name /
    // modified / stored order / ascending) keep the OFFSET path, since the
    // keyset order is created_time DESC only (hybrid fallback — never
    // silently reorders results).
    let (files, total_count, next_cursor): (Vec<FilezFile>, u64, Option<FileKeysetCursor>) =
        if request_body.sort.is_none() {
            let cursor = request_body
                .cursor
                .as_ref()
                .map(|c| (c.created_time, c.file_id));
            let files_query = FileGroup::list_files_keyset(
                &database,
                &request_body.file_group_id,
                cursor,
                request_body.limit,
            );
            let (files, total_count): (Vec<FilezFile>, u64) = with_timing!(
                match tokio::join!(files_query, file_group_item_count_query) {
                    (Ok(files), Ok(total_count)) => (files, total_count),
                    (Err(e), _) => return Err(e.into()),
                    (_, Err(e)) => return Err(e.into()),
                },
                "Database operations to keyset-list files and get file count",
                timing
            );
            // A full page means more rows may follow — hand back the cursor.
            let page_size = request_body.limit.unwrap_or(50) as usize;
            let next_cursor = if page_size > 0 && files.len() >= page_size {
                files.last().map(|f| FileKeysetCursor {
                    created_time: f.created_time,
                    file_id: f.id.0,
                })
            } else {
                None
            };
            (files, total_count, next_cursor)
        } else {
            let files_query = FileGroup::list_files(
                &database,
                &request_body.file_group_id,
                request_body.from_index,
                request_body.limit,
                request_body.sort.clone(),
            );
            let (files, total_count): (Vec<FilezFile>, u64) = with_timing!(
                match tokio::join!(files_query, file_group_item_count_query) {
                    (Ok(files), Ok(total_count)) => (files, total_count),
                    (Err(e), _) => return Err(e.into()),
                    (_, Err(e)) => return Err(e.into()),
                },
                "Database operations to list files and get file count",
                timing
            );
            (files, total_count, None)
        };

    return Ok(Json(ApiResponse {
        status: ApiResponseStatus::Success {},
        message: "Got file list".to_string(),
        data: Some(ListFilesResponseBody {
            files,
            total_count,
            next_cursor,
        }),
    }));
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub struct ListFilesRequestBody {
    pub file_group_id: FileGroupId,
    /// OFFSET pagination cursor. Used only for explicit (non-default) sorts.
    /// For the default `created_time DESC` sort the keyset `cursor` is used
    /// instead and `from_index` is ignored (PERF §4.1/§4.2).
    pub from_index: Option<u64>,
    pub limit: Option<u64>,
    pub sort: Option<ListFilesSorting>,
    /// Keyset pagination cursor for the DEFAULT sort (`created_time DESC`).
    /// Pass the previous page's `next_cursor`; omit for the first page.
    pub cursor: Option<FileKeysetCursor>,
}

/// Keyset cursor for the default `(created_time DESC, id DESC)` file order.
#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub struct FileKeysetCursor {
    pub created_time: chrono::NaiveDateTime,
    pub file_id: Uuid,
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub enum ListFilesSorting {
    StoredSortOrder(ListFilesStoredSortOrder),
    SortOrder(ListFilesSortOrder),
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub struct ListFilesSortOrder {
    pub sort_by: ListFilesSortBy,
    pub sort_order: Option<SortDirection>,
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub enum ListFilesSortBy {
    Name,
    CreatedTime,
    ModifiedTime,
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub struct ListFilesStoredSortOrder {
    pub stored_sort_order_id: Uuid,
    pub direction: Option<SortDirection>,
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, Validate)]
pub struct ListFilesResponseBody {
    pub files: Vec<FilezFile>,
    pub total_count: u64,
    /// Keyset cursor for the next page (default sort only). `None` when the
    /// last page was reached or an explicit sort used OFFSET pagination.
    pub next_cursor: Option<FileKeysetCursor>,
}
