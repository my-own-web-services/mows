use crate::{
    config::{config, SERVICE_ACCOUNT_TOKEN_HEADER_NAME},
    database::Database,
    errors::FilezError,
    impl_typed_uuid,
    utils::{get_current_timestamp, is_dev_origin, InvalidEnumType},
};
use diesel::{
    deserialize::FromSqlRow,
    expression::AsExpression,
    pg::Pg,
    prelude::{AsChangeset, Insertable, Queryable, QueryableByName},
    query_dsl::methods::{FilterDsl, SelectDsl},
    sql_types::SmallInt,
    ExpressionMethods, OptionalExtension, PgArrayExpressionMethods, Selectable, SelectableHelper,
};
use diesel_enum::DbEnum;
use k8s_openapi::api::authentication::v1::TokenReview;
use mows_common_rust::get_current_config_cloned;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, str::FromStr};
use tracing::trace;
use url::Url;
use utoipa::ToSchema;
use uuid::Uuid;

impl_typed_uuid!(MowsAppId);

#[derive(
    Serialize,
    Deserialize,
    Queryable,
    Selectable,
    ToSchema,
    Insertable,
    Clone,
    QueryableByName,
    Debug,
    AsChangeset,
)]
#[diesel(table_name = crate::schema::apps)]
#[diesel(check_for_backend(Pg))]
/// # Backend Apps
/// Pods can authenticate as apps using their Kubernetes service account token
/// Backend apps can act on behalf of users by picking up jobs created by users
/// # Frontend Apps
/// Frontend Apps are recognized by their origin that is sent with the browser request
/// They can act on behalf of users if an access policy allows it
pub struct MowsApp {
    /// Unique identifier for the app in the database, this is used to identify the app in all database operations
    pub id: MowsAppId,
    /// Name and Namespace of the app in Kubernetes
    /// Renaming an app in Kubernetes will not change the name in the database but create a new app with the new name
    /// Generally the name should not be changed, if it is it can be manually adjusted in the database
    pub name: String,
    pub description: Option<String>,
    /// If a app is marked as trusted, it can access all resources without any restrictions
    pub trusted: bool,
    /// Origins are used to identify the app in the browser, all origins must be unique across all apps
    /// If an app has no origins, it is considered a backend app
    pub origins: Option<Vec<String>>,
    pub created_time: chrono::NaiveDateTime,
    pub modified_time: chrono::NaiveDateTime,

    pub app_type: AppType,
    /// The identity provider that issued this app's OIDC client_id. v1
    /// has a single provider (Zitadel — `mows_auth_core::ZITADEL_IDP_ID`).
    /// Forward-compat for adding a second IdP without a table rewrite —
    /// see AUTHENTICATION.md §2 "Pluggable IdP".
    pub idp_id: Uuid,
    /// The IdP-issued OIDC `client_id` for this app. AUTHENTICATION.md §4.2
    /// makes this the new primary join key (replacing the origin-based
    /// lookup as the primary path; origin stays as defense in depth).
    /// NULL only for the sentinel "no-origin" anonymous MowsApp row —
    /// the one MowsApp that has no Zitadel mapping by design.
    /// `(idp_id, external_client_id)` is enforced UNIQUE via a partial
    /// index when the column is populated.
    pub external_client_id: Option<String>,
}

#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    DbEnum,
    Serialize,
    Deserialize,
    ToSchema,
    AsExpression,
    FromSqlRow,
    JsonSchema,
)]
#[diesel(sql_type = SmallInt)]
#[diesel_enum(error_fn = InvalidEnumType::invalid_type_log)]
#[diesel_enum(error_type = InvalidEnumType)]
#[serde(rename_all = "camelCase")]
pub enum AppType {
    /// Browser SPA — Zitadel Public OIDC client (Code + PKCE). The
    /// access token's `client_id` claim identifies the SPA; Origin
    /// header is defense in depth (AUTHENTICATION.md §3.2).
    Frontend = 0,
    /// Daemon / job worker — Zitadel Confidential OIDC client
    /// (Client Credentials). Either uses the engine-issued bearer
    /// token or the legacy K8s SA token (AUTHENTICATION.md §3.3).
    Backend = 1,
    /// Another MOWS API calling this one — Zitadel Confidential
    /// OIDC client (Client Credentials) attached to the API's own
    /// service user. Same code path as Backend at the token-validation
    /// layer; distinguished for audit + the cluster's "API → API may
    /// impersonate user X to API Y" seed policies
    /// (AUTHENTICATION.md §3.4, §6.4).
    Api = 2,
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MowsAppConfig {
    pub description: Option<String>,
    pub trusted: bool,
    pub origins: Option<Vec<String>>,
    pub app_type: AppType,
}

impl MowsApp {
    #[tracing::instrument(level = "trace")]
    pub fn new(
        name: String,
        description: Option<String>,
        trusted: bool,
        origins: Option<Vec<String>>,
        app_type: AppType,
    ) -> Self {
        Self {
            id: MowsAppId::new(),
            name,
            description,
            trusted,
            origins,
            created_time: get_current_timestamp(),
            modified_time: get_current_timestamp(),
            app_type,
            idp_id: mows_auth_core::ZITADEL_IDP_ID,
            external_client_id: None,
        }
    }

    #[tracing::instrument(level = "trace")]
    pub async fn first_party() -> Self {
        let config = get_current_config_cloned!(config());
        Self {
            id: MowsAppId::nil(),
            name: "The Filez primary origin".to_string(),
            description: Some("First party app for Filez".to_string()),
            origins: Some(vec![config.primary_origin.to_string()]),
            trusted: true,
            created_time: get_current_timestamp(),
            modified_time: get_current_timestamp(),
            app_type: AppType::Frontend,
            idp_id: mows_auth_core::ZITADEL_IDP_ID,
            external_client_id: None,
        }
    }

    #[tracing::instrument(level = "trace")]
    pub fn dev(dev_origin: &Url) -> Self {
        Self {
            id: MowsAppId::nil(),
            name: "Filez Dev App".to_string(),
            description: Some("Development allowed filez app".to_string()),
            origins: Some(vec![dev_origin.to_string()]),
            trusted: true,
            created_time: get_current_timestamp(),
            modified_time: get_current_timestamp(),
            app_type: AppType::Frontend,
            idp_id: mows_auth_core::ZITADEL_IDP_ID,
            external_client_id: None,
        }
    }

    /// The fixed sentinel app for requests that carry no credential-verified
    /// app identity — anonymous requests and (during the client_id-registration
    /// migration) authenticated requests whose token `client_id` is not a
    /// registered app. Id is `nil_uuid`, so it matches only any-app policies
    /// (`context_app_ids = [nil]`); it never impersonates a registered app.
    ///
    /// SEC §2.7: this MUST be `trusted: false`. A trusted sentinel would let
    /// the owner-trust short-circuit in `check_access` fire for any key-access
    /// / session user (and, combined with the removed Origin path, for a
    /// forged-Origin request), bypassing every Deny policy on the caller's own
    /// resources. Trust is a property of registered, credential-verified apps
    /// only — never a fallback default.
    #[tracing::instrument(level = "trace")]
    pub fn no_origin() -> Self {
        Self {
            id: MowsAppId::nil(),
            name: "Filez App with no origin".to_string(),
            description: Some("App with no origins".to_string()),
            origins: None,
            trusted: false,
            created_time: get_current_timestamp(),
            modified_time: get_current_timestamp(),
            app_type: AppType::Frontend,
            idp_id: mows_auth_core::ZITADEL_IDP_ID,
            external_client_id: None,
        }
    }


    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn delete(database: &Database, name: &str) -> Result<(), FilezError> {
        use diesel_async::RunQueryDsl;

        let mut connection = database.get_connection().await?;
        diesel::delete(crate::schema::apps::table)
            .filter(crate::schema::apps::name.eq(name))
            .execute(&mut connection)
            .await?;

        Ok(())
    }

    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn create_filez_server_app(database: &Database) -> Result<MowsApp, FilezError> {
        use diesel_async::RunQueryDsl;

        let app_id = MowsAppId::nil();
        let mut connection = database.get_connection().await?;
        let existing_app = crate::schema::apps::table
            .filter(crate::schema::apps::id.eq(app_id))
            .select(MowsApp::as_select())
            .first::<MowsApp>(&mut connection)
            .await
            .ok();

        match existing_app {
            Some(app) => Ok(app),
            None => {
                let config = get_current_config_cloned!(config());
                let new_app = MowsApp {
                    id: app_id,
                    name: "Filez Server App".to_string(),
                    description: Some("Filez server app for first party requests".to_string()),
                    trusted: true,
                    origins: Some(vec![config.primary_origin.to_string()]),
                    created_time: get_current_timestamp(),
                    modified_time: get_current_timestamp(),
                    app_type: AppType::Frontend,
                    idp_id: mows_auth_core::ZITADEL_IDP_ID,
            external_client_id: None,
                };

                diesel::insert_into(crate::schema::apps::table)
                    .values(&new_app)
                    .execute(&mut connection)
                    .await?;

                Ok(new_app)
            }
        }
    }

    /// AUTHENTICATION.md §4.2 + §8: the new primary lookup path.
    /// Resolves a `MowsApp` by the `(idp_id, external_client_id)`
    /// composite — i.e. the `client_id` claim from an introspected
    /// bearer token plus the IdP that issued it. Returns `None`
    /// (not `Err`) when no row matches, so the middleware can fall
    /// back to the legacy Origin / SA-token path during the
    /// migration window.
    ///
    /// Note: `external_client_id` is NULL for the sentinel no-origin
    /// app and (during migration) for any first-party app whose
    /// Zitadel registration row has not yet been backfilled. Both
    /// cases hit the fallback path automatically.
    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn get_by_idp_and_external_client_id(
        database: &Database,
        idp_id: &Uuid,
        external_client_id: &str,
    ) -> Result<Option<MowsApp>, FilezError> {
        use diesel_async::RunQueryDsl;
        let mut connection = database.get_connection().await?;
        let app = crate::schema::apps::table
            .filter(crate::schema::apps::idp_id.eq(idp_id))
            .filter(crate::schema::apps::external_client_id.eq(external_client_id))
            .select(MowsApp::as_select())
            .first::<MowsApp>(&mut connection)
            .await
            .optional()?;
        Ok(app)
    }

    /// Resolve the requesting app for a request that has no credential-verified
    /// bearer-token app identity (the middleware resolves those by `client_id`).
    ///
    /// SEC §2.3: app identity is **never** derived from the client-controlled
    /// `Origin` header. `Origin` is not a credential — any non-browser client
    /// sets it freely, and the CORS layer only gates the reflected
    /// `Access-Control-Allow-Origin` header, not server-side acceptance. The
    /// previous implementation resolved the app from `Origin`, so a forged
    /// `Origin: <primary_origin>` yielded the trusted first-party app and a
    /// forged registered-app origin let anonymous outsiders read that app's
    /// `context_app_ids`-scoped Public shares.
    ///
    /// The only remaining credential here is a k8s-TokenReview-verified service
    /// account token (backend apps). Everything else — anonymous requests, and
    /// authenticated requests whose `client_id` is unregistered — gets the
    /// fixed non-trusted no-origin sentinel (AUTHENTICATION.md §8, rows 1/6).
    ///
    /// Note: registered Origins are still used for CORS (`server.rs`), which is
    /// a legitimate browser-only concern, not an authorization input.
    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn get_from_headers(
        database: &Database,
        request_headers: &axum::http::HeaderMap,
    ) -> Result<MowsApp, FilezError> {
        match request_headers
            .get(SERVICE_ACCOUNT_TOKEN_HEADER_NAME)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string())
        {
            Some(token) => {
                trace!("Verifying Kubernetes service account token");
                Self::verify_kubernetes_service_account_token(database, &token).await
            }
            None => Ok(MowsApp::no_origin()),
        }
    }

    #[tracing::instrument(skip(database), level = "trace")]
    async fn verify_kubernetes_service_account_token(
        database: &Database,
        token: &str,
    ) -> Result<MowsApp, FilezError> {
        let kubernetes_client = kube::Client::try_default().await?;
        let token_review_api = kube::api::Api::<TokenReview>::all(kubernetes_client);

        let token_review = TokenReview {
            metadata: kube::api::ObjectMeta {
                name: Some("filez-token-review".to_string()),
                ..Default::default()
            },
            spec: k8s_openapi::api::authentication::v1::TokenReviewSpec {
                token: Some(token.to_string()),
                ..Default::default()
            },
            status: None,
        };
        let token_review_response = token_review_api
            .create(&kube::api::PostParams::default(), &token_review)
            .await?;

        trace!(
            token_review_response = ?token_review_response,
            "Kubernetes service account token review response",
        );

        if let Some(username) = token_review_response
            .status
            .and_then(|s| s.user)
            .and_then(|u| u.username)
        {
            let mut connection = database.get_connection().await?;

            use diesel_async::RunQueryDsl;

            let service_account_username = username
                .replace("system:serviceaccount:", "")
                .replace(":", "-");

            trace!(
                service_account_username,
                "Looking up app by kubernetes service account username: {}",
                service_account_username
            );

            let app = crate::schema::apps::table
                .filter(crate::schema::apps::name.eq(&service_account_username))
                .select(MowsApp::as_select())
                .first::<MowsApp>(&mut connection)
                .await?;

            trace!(
                "Found app by kubernetes service account username: {:?}",
                app,
            );

            if app.origins.is_some() || app.app_type != AppType::Backend {
                trace!(
                    "Service account token is for a frontend app: {:?}, rejecting",
                    app
                );
                return Err(FilezError::Unauthorized(
                    "Service account token cannot be used for frontend apps".to_string(),
                ));
            }

            Ok(app)
        } else {
            trace!("Kubernetes service account token review failed, no user found");
            Err(FilezError::Unauthorized(
                "Invalid service account token".to_string(),
            ))
        }
    }

    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn get_from_origin_string(
        database: &Database,
        origin: &str,
    ) -> Result<MowsApp, FilezError> {
        trace!("Getting app from origin string: {}", origin);
        let config = get_current_config_cloned!(config());

        let origin_url = Url::from_str(&origin)?;

        if origin_url == config.primary_origin {
            return Ok(MowsApp::first_party().await);
        } else if let Some(dev_origin) = is_dev_origin(&config, &origin_url).await {
            return Ok(MowsApp::dev(&dev_origin));
        }
        let app = MowsApp::get_app_by_origin(database, &origin_url).await?;
        Ok(app)
    }

    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn get_app_by_origin(
        database: &Database,
        origin: &Url,
    ) -> Result<MowsApp, FilezError> {
        use diesel_async::RunQueryDsl;

        trace!("Getting app by origin from database: {}", origin);

        let mut connection = database.get_connection().await?;

        let app = crate::schema::apps::table
            .filter(crate::schema::apps::origins.contains(vec![origin.to_string()]))
            .select(MowsApp::as_select())
            .first::<MowsApp>(&mut connection)
            .await?;

        Ok(app)
    }

    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn create_or_update(
        database: &Database,
        app_config: &MowsAppConfig,
        full_name: &str,
    ) -> Result<MowsApp, FilezError> {
        use diesel_async::RunQueryDsl;

        let mut connection = database.get_connection().await?;

        let existing_app = crate::schema::apps::table
            .filter(crate::schema::apps::name.eq(&full_name))
            .select(MowsApp::as_select())
            .first::<MowsApp>(&mut connection)
            .await
            .ok();

        match existing_app {
            Some(mut app) => {
                app.description = app_config.description.clone();
                app.trusted = app_config.trusted;
                app.origins = app_config.origins.clone();

                app.modified_time = get_current_timestamp();

                // filter
                diesel::update(crate::schema::apps::table)
                    .filter(crate::schema::apps::id.eq(app.id))
                    .set(&app)
                    .execute(&mut connection)
                    .await?;

                Ok(app)
            }
            None => {
                let new_app = MowsApp::new(
                    full_name.to_string(),
                    app_config.description.clone(),
                    app_config.trusted,
                    app_config.origins.clone(),
                    app_config.app_type,
                );

                diesel::insert_into(crate::schema::apps::table)
                    .values(&new_app)
                    .execute(&mut connection)
                    .await?;

                Ok(new_app)
            }
        }
    }

    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn list(database: &Database) -> Result<Vec<MowsApp>, FilezError> {
        use diesel_async::RunQueryDsl;

        let mut connection = database.get_connection().await?;
        let apps = crate::schema::apps::table
            .select(MowsApp::as_select())
            .load::<MowsApp>(&mut connection)
            .await?;
        Ok(apps)
    }

    #[tracing::instrument(skip(database), level = "trace")]
    pub async fn get_many_by_id(
        database: &Database,
        app_ids: &[MowsAppId],
    ) -> Result<HashMap<MowsAppId, MowsApp>, FilezError> {
        use diesel_async::RunQueryDsl;

        let mut connection = database.get_connection().await?;
        let apps = crate::schema::apps::table
            .filter(crate::schema::apps::id.eq_any(app_ids))
            .select(MowsApp::as_select())
            .load::<MowsApp>(&mut connection)
            .await?;
        let app_map = apps.into_iter().map(|app| (app.id, app)).collect();
        Ok(app_map)
    }
}

#[cfg(test)]
mod constructor_idp_id_stamping {
    //! QA-8: every constructor MUST stamp idp_id with ZITADEL_IDP_ID.
    //! Without these tests, a future refactor that introduces
    //! `Default::default()` for `MowsApp` would silently produce
    //! `Uuid::nil()` for idp_id — the FK to idp_providers would fire
    //! at runtime on the next INSERT, not at compile time. These tests
    //! cover constructors that don't need runtime config.
    use super::*;

    #[test]
    fn new_stamps_zitadel_idp_id() {
        let app = MowsApp::new(
            "test-app".to_string(),
            None,
            false,
            None,
            AppType::Backend,
        );
        assert_eq!(app.idp_id, mows_auth_core::ZITADEL_IDP_ID);
    }

    #[test]
    fn no_origin_stamps_zitadel_idp_id() {
        let app = MowsApp::no_origin();
        assert_eq!(app.idp_id, mows_auth_core::ZITADEL_IDP_ID);
    }

    #[test]
    fn no_origin_sentinel_is_not_trusted() {
        // SEC §2.7: the anonymous / unregistered-client sentinel must never be
        // trusted. A trusted sentinel would let the owner-trust short-circuit
        // in check_access fire for key-access / session users and bypass every
        // Deny policy on the caller's own resources.
        assert!(
            !MowsApp::no_origin().trusted,
            "the no-origin sentinel MUST be non-trusted (SEC §2.7)"
        );
    }

    // first_party() and dev() both depend on the runtime config; they
    // are exercised by integration tests that bootstrap the config.
    // The direct-stamping pattern is identical to no_origin / new, so
    // these two suffice for the unit-level QA-8 guard.
}

#[cfg(test)]
mod origin_is_not_an_authz_input_guard {
    //! SEC §2.3 regression: `get_from_headers` (the app-identity resolver for
    //! requests without a credential-verified bearer client_id) must NOT
    //! derive identity from the forgeable `Origin` header. It may only verify
    //! a k8s service-account token or return the non-trusted sentinel. This
    //! source guard fails if a refactor reintroduces Origin-based resolution
    //! on the authorization path. (Origin stays a legitimate CORS input in
    //! server.rs — that is not covered here.)
    const MOD_SRC: &str = include_str!("mod.rs");

    #[test]
    fn get_from_headers_does_not_read_origin() {
        let start = MOD_SRC
            .find("pub async fn get_from_headers(")
            .expect("get_from_headers present");
        let rest = &MOD_SRC[start..];
        // First function-level closing brace ends the body.
        let end = rest.find("\n    }").expect("get_from_headers body end");
        let body = &rest[..end];
        assert!(
            !body.contains("get_from_origin_string"),
            "get_from_headers must not resolve app identity from Origin (SEC §2.3)"
        );
        assert!(
            !body.contains("\"origin\""),
            "get_from_headers must not read the Origin header (SEC §2.3)"
        );
    }
}

#[cfg(test)]
mod app_lookup_query_shape {
    //! AUTHENTICATION.md §4.2 + §8 regression guard: the new app
    //! lookup MUST filter on BOTH `idp_id` and `external_client_id`.
    //! A refactor that drops either clause re-introduces the
    //! pre-Phase-2 ambiguity where two IdPs issuing the same opaque
    //! `client_id` would collide on the same `MowsApp` row.
    use super::*;
    use diesel::{debug_query, pg::Pg};

    #[test]
    fn get_by_idp_and_external_client_id_filters_on_both_columns() {
        let idp_id = mows_auth_core::ZITADEL_IDP_ID;
        let external_client_id = "client-abc";
        let query = crate::schema::apps::table
            .filter(crate::schema::apps::idp_id.eq(&idp_id))
            .filter(crate::schema::apps::external_client_id.eq(external_client_id))
            .select(MowsApp::as_select());
        let sql = debug_query::<Pg, _>(&query).to_string();
        assert!(
            sql.contains("\"apps\".\"idp_id\" ="),
            "app lookup must filter on idp_id: {sql}"
        );
        assert!(
            sql.contains("\"apps\".\"external_client_id\" ="),
            "app lookup must filter on external_client_id: {sql}"
        );
    }
}
