//! Values resolution for compose projects: which base values file a project
//! uses, which per-environment overlays are applied on top of it, how they
//! are merged, and how the selection is recorded so a later render cannot
//! silently switch environments.
//!
//! # Base file
//!
//! The first existing file of `values.yaml`, `values.yml`, `values.json` in
//! the manifest directory; with none of them present the values are an empty
//! map. This is the behaviour every `manifestVersion: "0.1"` project has
//! always had.
//!
//! `spec.compose.valuesFilePath` selects the base ONLY from
//! `manifestVersion: "0.2"` on. Under `"0.1"` the key is inert, exactly as it
//! always was: several 0.1 projects point it at a PARTIAL environment file
//! (`./values/development.yaml`) while their operators overwrite `values.yaml`
//! to pick an environment, so honouring it there would silently swap their
//! base. A 0.1 manifest that names a different file gets a warning on every
//! render instead. From 0.2 on, the configured file IS the base — it must be a
//! complete values file, and a path that does not exist is an error, never a
//! silent fallback.
//!
//! # Overlays
//!
//! Zero or more `--values` files deep-merged onto the base, in order (later
//! wins):
//!
//! - mapping onto mapping: merged key by key, recursively
//! - anything else (scalar, sequence, `null`, or a type change): the overlay
//!   value replaces the base value wholesale — sequences are NOT concatenated
//! - `null` SETS the key to null. It never deletes it: the templates read keys
//!   directly and gtmpl refuses to render a missing field, while a null value
//!   renders through `default` and is false in `if` — the same "off" the base
//!   files already use (`postgresHostPort: null`).
//!
//! A key an overlay introduces that the values merged so far do not have is
//! reported on every render: a template can only read keys the base declares
//! (anything else is a `no field` error), so such a key is almost always a
//! typo that would otherwise silently do nothing.
//!
//! # Recorded selection
//!
//! Every render writes the selection (base + overlays) to
//! `.results/.mows-values.yaml`. A later render whose selection differs is
//! refused unless `--values-reset` is given, so one forgotten `--values` on a
//! production host cannot quietly re-render the base (the dev stack).

use gtmpl_ng::helm_functions::serde_json_value_to_gtmpl_value;
use gtmpl_ng::{self as gtmpl};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use tracing::debug;

use super::manifest::MowsManifest;
use crate::error::{IoResultExt, MowsError, Result};
use crate::template::variables::load_structured_file;

/// Base values files tried, in order, when no `valuesFilePath` selects one.
pub(crate) const DEFAULT_VALUES_CANDIDATES: [&str; 3] =
    ["values.yaml", "values.yml", "values.json"];

/// First `manifestVersion` (major, minor) whose `spec.compose.valuesFilePath`
/// selects the base values file.
pub(crate) const VALUES_FILE_PATH_MIN_MANIFEST_VERSION: (u64, u64) = (0, 2);

/// File inside the results directory that records the values selection the
/// directory was rendered from.
pub(crate) const VALUES_RECORD_FILE_NAME: &str = ".mows-values.yaml";

/// Join `relative` onto `base`, dropping `.` components so error messages and
/// watch lists show `dir/values.yaml` rather than `dir/./values.yaml`.
/// An absolute `relative` replaces `base`, as with [`Path::join`].
fn join_clean(base: &Path, relative: &Path) -> PathBuf {
    let mut out = if relative.is_absolute() {
        PathBuf::new()
    } else {
        base.to_path_buf()
    };
    for component in relative.components() {
        if component != Component::CurDir {
            out.push(component.as_os_str());
        }
    }
    out
}

/// Parse `manifestVersion` as `(major, minor)`. `None` when it is not of the
/// form `<number>[.<number>[...]]`.
fn parse_manifest_version(version: &str) -> Option<(u64, u64)> {
    let mut parts = version.trim().split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = match parts.next() {
        Some(minor) => minor.parse().ok()?,
        None => 0,
    };
    Some((major, minor))
}

/// Whether this manifest's `spec.compose.valuesFilePath` selects the base.
pub(crate) fn manifest_honours_values_file_path(manifest: &MowsManifest) -> bool {
    parse_manifest_version(&manifest.manifest_version)
        .is_some_and(|version| version >= VALUES_FILE_PATH_MIN_MANIFEST_VERSION)
}

/// The base values file of a project, plus a `valuesFilePath` the manifest
/// sets but that does not apply under its `manifestVersion`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct BaseValues {
    /// `None`: no values file, the values are an empty map.
    pub path: Option<PathBuf>,
    /// The configured `valuesFilePath`, when it is inert (manifestVersion
    /// below 0.2) AND names something other than [`Self::path`].
    pub ignored_values_file_path: Option<String>,
}

fn first_default_candidate(dir: &Path) -> Option<PathBuf> {
    DEFAULT_VALUES_CANDIDATES
        .iter()
        .map(|name| dir.join(name))
        .find(|path| path.is_file())
}

/// Resolve the base values file of the project in `dir` (see the module docs).
///
/// Errors only when the manifest's `valuesFilePath` applies (manifestVersion
/// 0.2+) and is empty or does not name an existing file.
pub(crate) fn resolve_base_values(dir: &Path, manifest: &MowsManifest) -> Result<BaseValues> {
    let configured = manifest
        .spec
        .compose
        .as_ref()
        .and_then(|compose| compose.values_file_path.as_deref());

    if !manifest_honours_values_file_path(manifest) {
        let path = first_default_candidate(dir);
        let ignored = configured.filter(|configured| {
            let named = join_clean(dir, Path::new(configured));
            path.as_ref() != Some(&named)
        });
        debug!("Base values file (default candidate): {:?}", path);
        return Ok(BaseValues {
            path,
            ignored_values_file_path: ignored.map(str::to_string),
        });
    }

    let Some(configured) = configured else {
        let path = first_default_candidate(dir);
        debug!("Base values file (default candidate): {:?}", path);
        return Ok(BaseValues {
            path,
            ignored_values_file_path: None,
        });
    };

    if configured.trim().is_empty() {
        return Err(MowsError::Manifest(
            "spec.compose.valuesFilePath is set but empty; remove it to use the default \
             values.yaml/values.yml/values.json, or point it at a complete values file"
                .to_string(),
        ));
    }
    let path = join_clean(dir, Path::new(configured));
    if !path.is_file() {
        return Err(MowsError::path(
            &path,
            format!(
                "spec.compose.valuesFilePath '{}' in the manifest does not exist (or is not a file)",
                configured
            ),
        ));
    }
    debug!("Base values file (from valuesFilePath): {}", path.display());
    Ok(BaseValues {
        path: Some(path),
        ignored_values_file_path: None,
    })
}

/// Resolve `--values` paths against the current directory, like any other
/// path typed on a command line. Every file must exist.
pub(crate) fn resolve_overlay_paths(cli: &[PathBuf]) -> Result<Vec<PathBuf>> {
    let cwd = std::env::current_dir().io_context("Failed to get current directory")?;
    resolve_overlay_paths_in(cli, &cwd)
}

/// [`resolve_overlay_paths`] with an explicit working directory.
fn resolve_overlay_paths_in(cli: &[PathBuf], cwd: &Path) -> Result<Vec<PathBuf>> {
    let paths: Vec<PathBuf> = cli.iter().map(|p| join_clean(cwd, p)).collect();
    for path in &paths {
        if !path.is_file() {
            return Err(MowsError::path(
                path,
                "values overlay from --values does not exist (or is not a file)",
            ));
        }
        if looks_like_compose_file(path) {
            return Err(MowsError::path(
                path,
                "this looks like a docker compose file, not a values overlay. --values \
                 deep-merges a file into the template VALUES; compose files are not accepted",
            ));
        }
    }
    Ok(paths)
}

/// File names docker compose itself looks for (and their override variants).
fn looks_like_compose_file(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    let name = name.to_ascii_lowercase();
    (name.starts_with("docker-compose") || name.starts_with("compose"))
        && (name.ends_with(".yaml") || name.ends_with(".yml"))
}

/// Deep-merge `overlay` onto `base` in place (see the module docs): maps merge
/// recursively, everything else — `null` included — replaces.
pub(crate) fn deep_merge(base: &mut serde_json::Value, overlay: serde_json::Value) {
    match (base, overlay) {
        (serde_json::Value::Object(base_map), serde_json::Value::Object(overlay_map)) => {
            for (key, overlay_value) in overlay_map {
                match base_map.get_mut(&key) {
                    Some(base_value) => deep_merge(base_value, overlay_value),
                    None => {
                        base_map.insert(key, overlay_value);
                    }
                }
            }
        }
        (base, overlay) => *base = overlay,
    }
}

/// Dotted paths of the keys `overlay` introduces that `base` does not have.
/// Only descends while both sides are mappings; a key whose base value is a
/// scalar/list/null is a replacement, not an unknown key.
fn keys_missing_from(base: &serde_json::Value, overlay: &serde_json::Value) -> Vec<String> {
    fn walk(
        base: &serde_json::Map<String, serde_json::Value>,
        overlay: &serde_json::Map<String, serde_json::Value>,
        prefix: &str,
        out: &mut Vec<String>,
    ) {
        let mut keys: Vec<&String> = overlay.keys().collect();
        keys.sort();
        for key in keys {
            let path = if prefix.is_empty() {
                key.clone()
            } else {
                format!("{prefix}.{key}")
            };
            match (base.get(key), &overlay[key]) {
                (None, _) => out.push(path),
                (Some(serde_json::Value::Object(b)), serde_json::Value::Object(o)) => {
                    walk(b, o, &path, out)
                }
                _ => {}
            }
        }
    }
    let mut out = Vec::new();
    if let (serde_json::Value::Object(b), serde_json::Value::Object(o)) = (base, overlay) {
        walk(b, o, "", &mut out);
    }
    out
}

/// Which values a render uses: the base file and the overlays on top of it.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub(crate) struct ValuesSelection {
    pub base: Option<PathBuf>,
    pub overlays: Vec<PathBuf>,
    /// See [`BaseValues::ignored_values_file_path`].
    pub ignored_values_file_path: Option<String>,
    /// `(overlay, dotted key)` for every key an overlay introduces that the
    /// values merged before it do not have.
    pub unknown_overlay_keys: Vec<(PathBuf, String)>,
}

/// The persisted form of a [`ValuesSelection`]: paths relative to the
/// manifest directory (absolute when outside it).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct ValuesRecord {
    base: Option<String>,
    overlays: Vec<String>,
}

/// `path` relative to `dir` when it lies inside it, else absolute. Both are
/// canonicalized first so `./x`, `../deployment/x` and symlinked cwds agree.
fn display_relative(path: &Path, dir: &Path) -> String {
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let dir = fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    match path.strip_prefix(&dir) {
        Ok(relative) => relative.display().to_string(),
        Err(_) => path.display().to_string(),
    }
}

impl ValuesSelection {
    fn record(&self, manifest_dir: &Path) -> ValuesRecord {
        ValuesRecord {
            base: self
                .base
                .as_ref()
                .map(|p| display_relative(p, manifest_dir)),
            overlays: self
                .overlays
                .iter()
                .map(|p| display_relative(p, manifest_dir))
                .collect(),
        }
    }

    /// One line naming the base and every overlay, e.g.
    /// `values.yaml + values/production.yaml (--values)`.
    pub(crate) fn describe(&self, manifest_dir: &Path) -> String {
        describe_record(&self.record(manifest_dir))
    }

    /// The lines every render prints, unconditionally (not through the log
    /// level): the selection, then one warning per inert `valuesFilePath` and
    /// per unknown overlay key.
    pub(crate) fn announcement(&self, manifest_dir: &Path) -> Vec<String> {
        let mut lines = vec![format!("values: {}", self.describe(manifest_dir))];
        if let Some(ignored) = &self.ignored_values_file_path {
            lines.push(format!(
                "warning: spec.compose.valuesFilePath '{}' is IGNORED under manifestVersion \
                 below \"{}.{}\"; the base values file is {}. To make it the base, set \
                 manifestVersion: \"{}.{}\" and point it at a COMPLETE values file; select an \
                 environment with --values instead.",
                ignored,
                VALUES_FILE_PATH_MIN_MANIFEST_VERSION.0,
                VALUES_FILE_PATH_MIN_MANIFEST_VERSION.1,
                self.base
                    .as_ref()
                    .map(|p| display_relative(p, manifest_dir))
                    .unwrap_or_else(|| "absent (empty values)".to_string()),
                VALUES_FILE_PATH_MIN_MANIFEST_VERSION.0,
                VALUES_FILE_PATH_MIN_MANIFEST_VERSION.1,
            ));
        }
        for (overlay, key) in &self.unknown_overlay_keys {
            lines.push(format!(
                "warning: values overlay {} sets '{}', which the base values do not have — \
                 a template cannot read it unless the base declares it (typo?)",
                display_relative(overlay, manifest_dir),
                key
            ));
        }
        lines
    }

    /// Print [`Self::announcement`]: the selection line on stdout, warnings on
    /// stderr.
    pub(crate) fn announce(&self, manifest_dir: &Path) {
        for line in self.announcement(manifest_dir) {
            if line.starts_with("warning:") {
                eprintln!("{line}");
            } else {
                println!("{line}");
            }
        }
    }

    /// Write the selection into `results_dir` (the staging dir during a
    /// render, so it is committed together with the files it describes).
    pub(crate) fn write_record(&self, manifest_dir: &Path, results_dir: &Path) -> Result<()> {
        let record = self.record(manifest_dir);
        let body = serde_yaml_neo::to_string(&record)?;
        let content = format!(
            "# Written by mpm on every render: the values this directory was rendered from\n\
             # (paths relative to the manifest directory). A later render with a different\n\
             # selection is refused unless it passes --values-reset.\n{body}"
        );
        let path = results_dir.join(VALUES_RECORD_FILE_NAME);
        fs::write(&path, content).io_context(format!("Failed to write '{}'", path.display()))
    }

    /// Compare against the selection recorded in `results_dir` by the last
    /// render. No record (first render, or rendered by an older mpm) passes.
    /// A differing selection is an error unless `reset` is set.
    pub(crate) fn check_against_record(
        &self,
        manifest_dir: &Path,
        results_dir: &Path,
        reset: bool,
    ) -> Result<()> {
        let path = results_dir.join(VALUES_RECORD_FILE_NAME);
        let content = match fs::read_to_string(&path) {
            Ok(content) => content,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => {
                return Err(MowsError::io(
                    format!("Failed to read '{}'", path.display()),
                    e,
                ))
            }
        };
        let current = self.record(manifest_dir);
        let recorded: Option<ValuesRecord> = serde_yaml_neo::from_str(&content).ok();
        if recorded.as_ref() == Some(&current) {
            return Ok(());
        }
        let recorded_text = recorded
            .as_ref()
            .map(describe_record)
            .unwrap_or_else(|| format!("unreadable ({})", path.display()));
        if reset {
            println!(
                "values: switching from [{}] to [{}] (--values-reset)",
                recorded_text,
                describe_record(&current)
            );
            return Ok(());
        }
        Err(MowsError::Validation(format!(
            "The values selection differs from the one {} was last rendered with:\n\
             \x20 last render:  {}\n\
             \x20 this command: {}\n\
             Re-run with the same --values flags as the last render, or pass --values-reset \
             to switch environments deliberately.",
            results_dir.display(),
            recorded_text,
            describe_record(&current)
        )))
    }
}

fn describe_record(record: &ValuesRecord) -> String {
    let base = record
        .base
        .clone()
        .unwrap_or_else(|| "(no values file)".to_string());
    if record.overlays.is_empty() {
        format!("{base} (no overlays)")
    } else {
        format!("{base} + {} (--values)", record.overlays.join(" + "))
    }
}

/// Load the project's values: the base file merged with every overlay in
/// order, and the selection that produced them. A missing or empty base
/// yields an empty map; a base that is not a mapping is an error.
pub(crate) fn load_merged_values(
    dir: &Path,
    manifest: &MowsManifest,
    overlays: &[PathBuf],
) -> Result<(gtmpl::Value, ValuesSelection)> {
    let base = resolve_base_values(dir, manifest)?;
    let mut merged = match &base.path {
        Some(path) => {
            debug!("Loading base values from: {}", path.display());
            load_structured_file(path)?
        }
        None => {
            debug!("No values file found, using empty values");
            serde_json::Value::Null
        }
    };
    if merged.is_null() {
        merged = serde_json::Value::Object(serde_json::Map::new());
    }
    if !merged.is_object() {
        return Err(MowsError::path(
            base.path.clone().unwrap_or_else(|| dir.to_path_buf()),
            "the base values file must contain a mapping at the top level",
        ));
    }

    let mut unknown_overlay_keys = Vec::new();
    for overlay_path in overlays {
        debug!("Applying values overlay: {}", overlay_path.display());
        let overlay = load_structured_file(overlay_path)?;
        match overlay {
            // An empty (or comments-only) overlay changes nothing.
            serde_json::Value::Null => {}
            serde_json::Value::Object(_) => {
                for key in keys_missing_from(&merged, &overlay) {
                    unknown_overlay_keys.push((overlay_path.clone(), key));
                }
                deep_merge(&mut merged, overlay)
            }
            _ => {
                return Err(MowsError::path(
                    overlay_path,
                    "values overlay must contain a mapping at the top level",
                ))
            }
        }
    }

    let selection = ValuesSelection {
        base: base.path,
        overlays: overlays.to_vec(),
        ignored_values_file_path: base.ignored_values_file_path,
        unknown_overlay_keys,
    };
    let values = match serde_json_value_to_gtmpl_value(merged) {
        value @ gtmpl::Value::Object(_) => value,
        _ => gtmpl::Value::Object(HashMap::new()),
    };
    Ok((values, selection))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::tempdir;

    fn manifest_with(version: &str, values_file_path: Option<&str>) -> MowsManifest {
        let yaml = match values_file_path {
            Some(path) => format!(
                "manifestVersion: \"{version}\"\nmetadata:\n  name: t\nspec:\n  compose:\n    valuesFilePath: {path}\n"
            ),
            None => format!("manifestVersion: \"{version}\"\nmetadata:\n  name: t\nspec:\n  compose: {{}}\n"),
        };
        serde_yaml_neo::from_str(&yaml).unwrap()
    }

    /// A manifest whose `valuesFilePath` applies (0.2+).
    fn manifest(values_file_path: Option<&str>) -> MowsManifest {
        manifest_with("0.2", values_file_path)
    }

    fn merged(base: serde_json::Value, overlays: &[serde_json::Value]) -> serde_json::Value {
        let mut out = base;
        for overlay in overlays {
            deep_merge(&mut out, overlay.clone());
        }
        out
    }

    // ---- deep_merge -----------------------------------------------------

    #[test]
    fn merge_nested_maps_recursively() {
        let out = merged(
            json!({"services": {"web": {"port": 80, "replicas": 1}, "db": {"mem": "1g"}}, "tls": false}),
            &[json!({"services": {"web": {"replicas": 3}}, "tls": true})],
        );
        assert_eq!(
            out,
            json!({"services": {"web": {"port": 80, "replicas": 3}, "db": {"mem": "1g"}}, "tls": true})
        );
    }

    #[test]
    fn merge_replaces_sequences_instead_of_concatenating() {
        let out = merged(
            json!({"cors": {"allowedOrigins": ["http://localhost:5180", "https://a.example"]}}),
            &[json!({"cors": {"allowedOrigins": ["https://b.example"]}})],
        );
        assert_eq!(out, json!({"cors": {"allowedOrigins": ["https://b.example"]}}));

        let emptied = merged(
            json!({"cors": {"allowedOrigins": ["http://localhost:5180"]}}),
            &[json!({"cors": {"allowedOrigins": []}})],
        );
        assert_eq!(emptied, json!({"cors": {"allowedOrigins": []}}));
    }

    #[test]
    fn merge_null_sets_the_key_to_null_and_never_deletes_it() {
        let out = merged(
            json!({"devDomain": "dev.example", "keep": 1, "nested": {"a": 1, "b": {"deep": true}}}),
            &[json!({"devDomain": null, "nested": {"b": null}, "fresh": {"x": null}})],
        );
        assert_eq!(
            out,
            json!({"devDomain": null, "keep": 1, "nested": {"a": 1, "b": null}, "fresh": {"x": null}})
        );
    }

    #[test]
    fn merge_type_change_replaces() {
        let out = merged(
            json!({"a": {"nested": 1}, "b": "scalar"}),
            &[json!({"a": "now-a-scalar", "b": {"now": "a-map"}})],
        );
        assert_eq!(out, json!({"a": "now-a-scalar", "b": {"now": "a-map"}}));
    }

    #[test]
    fn merge_applies_multiple_overlays_in_order() {
        let base = json!({"routing": "local", "tls": false, "replicas": 1, "list": [1]});
        let first = json!({"routing": "domain", "tls": true, "replicas": 2, "list": [2, 3]});
        let second = json!({"replicas": 5, "tls": null});
        assert_eq!(
            merged(base.clone(), &[first.clone(), second.clone()]),
            json!({"routing": "domain", "tls": null, "replicas": 5, "list": [2, 3]})
        );
        assert_eq!(
            merged(base, &[second, first]),
            json!({"routing": "domain", "tls": true, "replicas": 2, "list": [2, 3]})
        );
    }

    #[test]
    fn merge_keeps_base_nulls_that_no_overlay_touches() {
        let out = merged(json!({"lanIp": null, "a": 1}), &[json!({"a": 2})]);
        assert_eq!(out, json!({"lanIp": null, "a": 2}));
    }

    #[test]
    fn keys_missing_from_reports_typos_but_not_replacements() {
        let base = json!({"services": {"web": {"replicas": 1}, "db": null}, "list": [1], "tls": false});
        let overlay = json!({
            "servics": {"web": {"replicas": 3}},
            "services": {"web": {"replicas": 3, "replcas": 2}, "db": {"mem": "1g"}},
            "list": {"now": "a-map"},
            "tls": true
        });
        assert_eq!(
            keys_missing_from(&base, &overlay),
            vec!["services.web.replcas".to_string(), "servics".to_string()]
        );
    }

    // ---- resolve_base_values -------------------------------------------

    #[test]
    fn manifest_version_gate() {
        for (version, honours) in [
            ("0.1", false),
            ("0.2", true),
            ("0.10", true),
            ("1", true),
            ("1.0", true),
            ("0", false),
            ("", false),
            ("abc", false),
            (" 0.2 ", true),
        ] {
            assert_eq!(
                manifest_honours_values_file_path(&manifest_with(version, None)),
                honours,
                "manifestVersion {version:?}"
            );
        }
    }

    #[test]
    fn base_unset_uses_default_candidates_in_order() {
        let dir = tempdir().unwrap();
        let resolve = |dir: &Path| resolve_base_values(dir, &manifest(None)).unwrap().path;
        assert_eq!(resolve(dir.path()), None);

        fs::write(dir.path().join("values.json"), "{}").unwrap();
        assert_eq!(resolve(dir.path()), Some(dir.path().join("values.json")));

        fs::write(dir.path().join("values.yaml"), "a: 1").unwrap();
        assert_eq!(resolve(dir.path()), Some(dir.path().join("values.yaml")));
    }

    #[test]
    fn base_set_is_resolved_relative_to_the_manifest_dir_from_0_2() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("values.yaml"), "which: default").unwrap();
        fs::create_dir_all(dir.path().join("values")).unwrap();
        fs::write(dir.path().join("values/base.yaml"), "which: configured").unwrap();

        let base = resolve_base_values(dir.path(), &manifest(Some("./values/base.yaml"))).unwrap();
        // `.` components are dropped, and the configured file wins over values.yaml.
        assert_eq!(base.path, Some(dir.path().join("values").join("base.yaml")));
        assert_eq!(base.ignored_values_file_path, None);
    }

    /// Backwards compatibility: under manifestVersion 0.1 the key is inert, as
    /// it always was. Several 0.1 projects point it at a PARTIAL dev file
    /// while operators overwrite `values.yaml` to pick an environment
    /// (`cp values/production.yaml values.yaml`); the base must stay
    /// `values.yaml`, whatever `valuesFilePath` says.
    #[test]
    fn base_under_0_1_ignores_values_file_path_and_reports_it() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("values.yaml"), "routing: domain\n").unwrap();
        fs::create_dir_all(dir.path().join("values")).unwrap();
        fs::write(dir.path().join("values/development.yaml"), "routing: local\n").unwrap();

        let legacy = manifest_with("0.1", Some("./values/development.yaml"));
        let base = resolve_base_values(dir.path(), &legacy).unwrap();
        assert_eq!(base.path, Some(dir.path().join("values.yaml")));
        assert_eq!(
            base.ignored_values_file_path.as_deref(),
            Some("./values/development.yaml")
        );

        // Through the whole merge: the operator's values.yaml is what renders.
        let (values, selection) = load_merged_values(dir.path(), &legacy, &[]).unwrap();
        assert_eq!(
            object(&values).get("routing"),
            Some(&gtmpl::Value::String("domain".into()))
        );
        let lines = selection.announcement(dir.path());
        assert_eq!(lines[0], "values: values.yaml (no overlays)");
        assert!(lines[1].contains("IGNORED"), "{lines:?}");
        assert!(lines[1].contains("./values/development.yaml"), "{lines:?}");

        // A missing configured file is not an error under 0.1 either.
        let missing = manifest_with("0.1", Some("./values/nope.yaml"));
        assert_eq!(
            resolve_base_values(dir.path(), &missing).unwrap().path,
            Some(dir.path().join("values.yaml"))
        );
    }

    #[test]
    fn base_under_0_1_pointing_at_the_default_is_silent() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("values.yaml"), "a: 1\n").unwrap();
        let base =
            resolve_base_values(dir.path(), &manifest_with("0.1", Some("./values.yaml"))).unwrap();
        assert_eq!(base.path, Some(dir.path().join("values.yaml")));
        assert_eq!(base.ignored_values_file_path, None);
    }

    #[test]
    fn base_set_but_missing_is_an_error_not_a_fallback() {
        let dir = tempdir().unwrap();
        // A default candidate exists — it must NOT be used silently.
        fs::write(dir.path().join("values.yaml"), "a: 1").unwrap();
        let err = resolve_base_values(dir.path(), &manifest(Some("./values/prod.yaml")))
            .unwrap_err()
            .to_string();
        assert!(err.contains("valuesFilePath"), "{err}");
        assert!(err.contains("./values/prod.yaml"), "{err}");
    }

    #[test]
    fn base_set_but_empty_is_an_error() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("values.yaml"), "a: 1").unwrap();
        let err = resolve_base_values(dir.path(), &manifest(Some("\"\"")))
            .unwrap_err()
            .to_string();
        assert!(err.contains("empty"), "{err}");
    }

    // ---- resolve_overlay_paths_in --------------------------------------

    #[test]
    fn overlays_resolve_against_cwd_and_must_exist() {
        let cwd = tempdir().unwrap();
        fs::create_dir_all(cwd.path().join("values")).unwrap();
        fs::write(cwd.path().join("values/prod.yaml"), "a: 1").unwrap();
        assert_eq!(
            resolve_overlay_paths_in(&[PathBuf::from("./values/prod.yaml")], cwd.path()).unwrap(),
            vec![cwd.path().join("values").join("prod.yaml")]
        );
        assert!(resolve_overlay_paths_in(&[], cwd.path()).unwrap().is_empty());

        let err = resolve_overlay_paths_in(&[PathBuf::from("nope.yaml")], cwd.path())
            .unwrap_err()
            .to_string();
        assert!(err.contains("--values"), "{err}");
    }

    #[test]
    fn overlays_reject_compose_files() {
        let cwd = tempdir().unwrap();
        for name in [
            "docker-compose.override.yml",
            "docker-compose.yaml",
            "compose.yaml",
            "Compose.override.YML",
        ] {
            fs::write(cwd.path().join(name), "services: {}\n").unwrap();
            let err = resolve_overlay_paths_in(&[PathBuf::from(name)], cwd.path())
                .unwrap_err()
                .to_string();
            assert!(err.contains("compose file"), "{name}: {err}");
        }
        fs::write(cwd.path().join("production.yaml"), "a: 1\n").unwrap();
        assert!(resolve_overlay_paths_in(&[PathBuf::from("production.yaml")], cwd.path()).is_ok());
    }

    // ---- load_merged_values --------------------------------------------

    fn object(value: &gtmpl::Value) -> &HashMap<String, gtmpl::Value> {
        match value {
            gtmpl::Value::Object(map) => map,
            other => panic!("expected object, got {:?}", other),
        }
    }

    #[test]
    fn load_merged_values_applies_yaml_and_json_overlays() {
        let dir = tempdir().unwrap();
        fs::write(
            dir.path().join("values.yaml"),
            "routing: local\ndevDomain: dev.example\nservices:\n  web:\n    replicas: 1\n    port: 80\n",
        )
        .unwrap();
        fs::write(
            dir.path().join("prod.yaml"),
            "routing: domain\ndevDomain: null\nservices:\n  web:\n    replicas: 3\n",
        )
        .unwrap();
        fs::write(
            dir.path().join("pin.json"),
            r#"{"services": {"web": {"port": 8080, "prot": 1}}}"#,
        )
        .unwrap();
        fs::write(dir.path().join("empty.yaml"), "# nothing here\n").unwrap();

        let overlays = [
            dir.path().join("prod.yaml"),
            dir.path().join("empty.yaml"),
            dir.path().join("pin.json"),
        ];
        let (values, selection) =
            load_merged_values(dir.path(), &manifest(None), &overlays).unwrap();
        let root = object(&values);
        assert_eq!(root.get("routing"), Some(&gtmpl::Value::String("domain".into())));
        assert_eq!(root.get("devDomain"), Some(&gtmpl::Value::Nil));
        let web = object(object(root.get("services").unwrap()).get("web").unwrap());
        assert_eq!(web.get("replicas"), Some(&serde_json_value_to_gtmpl_value(json!(3))));
        assert_eq!(web.get("port"), Some(&serde_json_value_to_gtmpl_value(json!(8080))));

        assert_eq!(selection.base, Some(dir.path().join("values.yaml")));
        assert_eq!(selection.overlays, overlays.to_vec());
        assert_eq!(
            selection.unknown_overlay_keys,
            vec![(dir.path().join("pin.json"), "services.web.prot".to_string())]
        );
        let lines = selection.announcement(dir.path());
        assert_eq!(
            lines[0],
            "values: values.yaml + prod.yaml + empty.yaml + pin.json (--values)"
        );
        assert!(
            lines.iter().any(|l| l.starts_with("warning:") && l.contains("services.web.prot")),
            "{lines:?}"
        );
    }

    #[test]
    fn load_merged_values_rejects_non_mapping_overlay() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("values.yaml"), "a: 1\n").unwrap();
        fs::write(dir.path().join("list.yaml"), "- a\n- b\n").unwrap();
        let err = load_merged_values(dir.path(), &manifest(None), &[dir.path().join("list.yaml")])
            .unwrap_err()
            .to_string();
        assert!(err.contains("mapping"), "{err}");
    }

    /// Behaviour change, deliberate: a base that is a list or a scalar used to
    /// render with whatever the loader produced (no value reachable by any
    /// `.key`); now it is an error naming the file.
    #[test]
    fn load_merged_values_rejects_non_mapping_base() {
        for content in ["- a\n- b\n", "just a string\n", "42\n"] {
            let dir = tempdir().unwrap();
            fs::write(dir.path().join("values.yaml"), content).unwrap();
            let err = load_merged_values(dir.path(), &manifest(None), &[])
                .unwrap_err()
                .to_string();
            assert!(err.contains("mapping"), "{content:?}: {err}");
            assert!(err.contains("values.yaml"), "{content:?}: {err}");
        }
    }

    #[test]
    fn load_merged_values_empty_base_is_an_empty_map() {
        for content in ["", "# only a comment\n", "null\n"] {
            let dir = tempdir().unwrap();
            fs::write(dir.path().join("values.yaml"), content).unwrap();
            let (values, _) = load_merged_values(dir.path(), &manifest(None), &[]).unwrap();
            assert!(object(&values).is_empty(), "{content:?}");
        }
    }

    #[test]
    fn load_merged_values_without_any_file_is_empty() {
        let dir = tempdir().unwrap();
        let (values, selection) = load_merged_values(dir.path(), &manifest(None), &[]).unwrap();
        assert!(object(&values).is_empty());
        assert_eq!(
            selection.describe(dir.path()),
            "(no values file) (no overlays)"
        );
    }

    // ---- recorded selection --------------------------------------------

    fn selection(dir: &Path, overlays: &[&str]) -> ValuesSelection {
        ValuesSelection {
            base: Some(dir.join("values.yaml")),
            overlays: overlays.iter().map(|o| dir.join(o)).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn record_roundtrip_and_mismatch_refusal() {
        let dir = tempdir().unwrap();
        let results = dir.path().join(".results");
        fs::create_dir_all(dir.path().join("values")).unwrap();
        fs::create_dir_all(&results).unwrap();
        fs::write(dir.path().join("values.yaml"), "a: 1\n").unwrap();
        fs::write(dir.path().join("values/production.yaml"), "a: 2\n").unwrap();

        let prod = selection(dir.path(), &["values/production.yaml"]);
        let plain = selection(dir.path(), &[]);

        // No record yet (first render / older mpm): anything goes.
        plain.check_against_record(dir.path(), &results, false).unwrap();

        prod.write_record(dir.path(), &results).unwrap();
        let written = fs::read_to_string(results.join(VALUES_RECORD_FILE_NAME)).unwrap();
        assert!(written.contains("values/production.yaml"), "{written}");
        assert!(written.contains("base: values.yaml"), "{written}");

        // Same selection passes, also when spelled through `./`.
        prod.check_against_record(dir.path(), &results, false).unwrap();
        selection(dir.path(), &["./values/production.yaml"])
            .check_against_record(dir.path(), &results, false)
            .unwrap();

        // The forgotten flag: refused, naming both selections.
        let err = plain
            .check_against_record(dir.path(), &results, false)
            .unwrap_err()
            .to_string();
        assert!(err.contains("values.yaml + values/production.yaml (--values)"), "{err}");
        assert!(err.contains("values.yaml (no overlays)"), "{err}");
        assert!(err.contains("--values-reset"), "{err}");

        // A different overlay order is a different selection too.
        fs::write(dir.path().join("values/site.yaml"), "a: 3\n").unwrap();
        selection(dir.path(), &["values/production.yaml", "values/site.yaml"])
            .write_record(dir.path(), &results)
            .unwrap();
        assert!(selection(dir.path(), &["values/site.yaml", "values/production.yaml"])
            .check_against_record(dir.path(), &results, false)
            .is_err());

        // --values-reset switches deliberately.
        plain.check_against_record(dir.path(), &results, true).unwrap();

        // An unreadable record is refused too (not silently accepted).
        fs::write(results.join(VALUES_RECORD_FILE_NAME), ": not yaml [").unwrap();
        let err = plain
            .check_against_record(dir.path(), &results, false)
            .unwrap_err()
            .to_string();
        assert!(err.contains("unreadable"), "{err}");
    }
}
