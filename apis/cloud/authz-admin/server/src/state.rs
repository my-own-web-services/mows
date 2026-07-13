use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    /// HTTP client used for every upstream call. Shared
    /// connection pool — never construct a per-request client.
    pub http: reqwest::Client,
    /// The configured upstream registry, resolved once at boot
    /// and never reloaded (config is read-only at runtime, same
    /// as realtime-server / filez-server).
    pub upstreams: Arc<crate::upstream::Registry>,
    /// SEC §2.8: whether the unverified dev identity headers are honored.
    /// Sourced from `AuthzAdminConfig::allow_dev_identity_headers`; false in
    /// production so a forged `x-realtime-user-id` / `x-filez-user-id` can
    /// neither satisfy the identity guard nor be forwarded upstream.
    pub allow_dev_identity_headers: bool,
}

impl AppState {
    pub fn new(
        upstreams: crate::upstream::Registry,
        allow_dev_identity_headers: bool,
    ) -> anyhow::Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .user_agent(concat!(
                "authz-admin-server/",
                env!("CARGO_PKG_VERSION")
            ))
            .build()
            .map_err(|e| anyhow::anyhow!("building reqwest client: {e}"))?;
        Ok(Self {
            http,
            upstreams: Arc::new(upstreams),
            allow_dev_identity_headers,
        })
    }
}
