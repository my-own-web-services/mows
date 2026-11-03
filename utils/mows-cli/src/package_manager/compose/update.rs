use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tracing::{debug, info, warn};

use crate::error::{IoResultExt, MowsError, Result};
use super::config::MowsConfig;
use super::{find_manifest_dir, find_manifest_file_from, find_manifest_in_repo};
use super::manifest::MowsManifest;
use super::values::resolve_base_values;

/// Backup state for rollback on update failure
struct UpdateBackup {
    values_content: String,
    values_path: PathBuf,
    generated_secrets: Option<String>,
    provided_secrets: Option<String>,
    manifest_dir: PathBuf,
}

impl UpdateBackup {
    /// Restore from backup on failure
    fn restore(self) -> Result<()> {
        warn!("Update failed, restoring previous state...");

        // Restore values file
        fs::write(&self.values_path, &self.values_content)
            .io_context("Failed to restore values file")?;

        // Restore secrets if they existed
        if let Some(secrets) = self.generated_secrets {
            let path = self.manifest_dir.join(super::RESULTS_DIR_NAME).join("generated-secrets.env");
            if let Some(parent) = path.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let _ = fs::write(&path, secrets);
        }

        if let Some(secrets) = self.provided_secrets {
            let path = self.manifest_dir.join("provided-secrets.env");
            let _ = fs::write(&path, secrets);
        }

        info!("Previous state restored");
        Ok(())
    }
}

/// Update the repository and merge values
pub fn compose_update() -> Result<()> {
    let base_dir = find_manifest_dir()?;

    info!("Updating project in: {}", base_dir.display());

    // Find the repo root (look for .git directory)
    let repo_root = find_repo_root(&base_dir)?;
    debug!("Repository root: {}", repo_root.display());

    // Get current manifest location
    let current_manifest_path = find_manifest_file_from(&base_dir)
        .ok_or_else(|| MowsError::Manifest("No mows-manifest.yaml found".to_string()))?;
    let current_manifest_dir = current_manifest_path
        .parent()
        .ok_or_else(|| format!("Invalid manifest path: {}", current_manifest_path.display()))?;
    debug!("Current manifest: {}", current_manifest_path.display());

    // Load current manifest to check for custom values path
    let current_manifest = MowsManifest::load(current_manifest_dir)?;

    // Create backup for potential rollback. The values file is the base the
    // renderer uses (`values.yaml`/`.yml`/`.json`, or `valuesFilePath` from
    // manifestVersion 0.2 on), so the merge below preserves the operator's
    // edits to THAT file.
    let values_path = find_values_file(current_manifest_dir, &current_manifest)?;
    let values_backup = fs::read_to_string(&values_path)
        .io_context(format!("Failed to backup values file '{}'", values_path.display()))?;

    let backup = UpdateBackup {
        values_content: values_backup.clone(),
        values_path: values_path.clone(),
        generated_secrets: backup_file(
            &current_manifest_dir.join(super::RESULTS_DIR_NAME),
            "generated-secrets.env",
        ).ok(),
        provided_secrets: backup_file(current_manifest_dir, "provided-secrets.env").ok(),
        manifest_dir: current_manifest_dir.to_path_buf(),
    };

    // Run the update with rollback on failure
    match do_update(&base_dir, &repo_root, current_manifest_dir, &values_backup) {
        Ok(()) => Ok(()),
        Err(e) => {
            // Attempt rollback
            if let Err(restore_err) = backup.restore() {
                return Err(MowsError::Message(format!(
                    "Update failed: {}\nAdditionally, failed to restore previous state: {}",
                    e, restore_err
                )));
            }
            Err(e)
        }
    }
}

/// Inner update implementation
fn do_update(
    base_dir: &Path,
    repo_root: &Path,
    current_manifest_dir: &Path,
    values_backup: &str,
) -> Result<()> {
    // Pull latest changes
    git_pull(repo_root)?;

    // Find the new manifest location (might have moved)
    let new_manifest_path = find_manifest_file_from(base_dir).unwrap_or_else(|| {
        // Manifest moved, search for it
        info!("Manifest not found at previous location, searching...");
        find_manifest_in_repo(repo_root).unwrap_or_default()
    });
    if !new_manifest_path.exists() {
        return Err(MowsError::Manifest("Manifest not found after update".to_string()));
    }
    let new_manifest_dir = new_manifest_path
        .parent()
        .ok_or_else(|| format!("Invalid manifest path: {}", new_manifest_path.display()))?;

    let manifest_moved = new_manifest_dir != current_manifest_dir;
    if manifest_moved {
        info!(
            "Manifest moved from {} to {}",
            current_manifest_dir.display(),
            new_manifest_dir.display()
        );
    }

    // Load new manifest
    let manifest = MowsManifest::load(new_manifest_dir)?;

    // Merge values.yaml
    let new_values_path = find_values_file(new_manifest_dir, &manifest)?;
    let new_values_content = fs::read_to_string(&new_values_path)
        .io_context(format!("Failed to read new values file '{}'", new_values_path.display()))?;

    let merged_values = merge_values(&values_backup, &new_values_content)?;
    fs::write(&new_values_path, &merged_values)
        .io_context(format!("Failed to write merged values to '{}'", new_values_path.display()))?;
    info!("Merged values.yaml");

    // If manifest moved, copy secrets to new location
    if manifest_moved {
        let new_results_dir = new_manifest_dir.join(super::RESULTS_DIR_NAME);
        fs::create_dir_all(&new_results_dir)
            .io_context(format!("Failed to create results directory '{}'", new_results_dir.display()))?;

        // Re-read secrets from current location (they were backed up before git pull)
        let generated_secrets = backup_file(
            &current_manifest_dir.join(super::RESULTS_DIR_NAME),
            "generated-secrets.env",
        ).ok();
        let provided_secrets = backup_file(current_manifest_dir, "provided-secrets.env").ok();

        if let Some(ref secrets) = generated_secrets {
            let dest = new_results_dir.join("generated-secrets.env");
            fs::write(&dest, secrets)
                .io_context("Failed to copy generated-secrets.env")?;
            info!("Copied generated-secrets.env to new location");
        }

        if let Some(ref secrets) = provided_secrets {
            let dest = new_manifest_dir.join("provided-secrets.env");
            fs::write(&dest, secrets)
                .io_context("Failed to copy provided-secrets.env")?;
            info!("Copied provided-secrets.env to new location");
        }

        // Also handle data directory if it exists
        let old_data_dir = current_manifest_dir.join("data");
        let new_data_dir = new_manifest_dir.join("data");
        if old_data_dir.exists() && !new_data_dir.exists() {
            // Create symlink to old data directory to preserve data
            info!("Creating symlink to preserve data directory");
            std::os::unix::fs::symlink(&old_data_dir, &new_data_dir)
                .io_context("Failed to link data directory")?;
        }

        // Update global config with new path (using with_locked for atomic read-modify-write)
        let relative_path = new_manifest_dir
            .strip_prefix(repo_root)
            .unwrap_or(Path::new("."))
            .to_path_buf();
        let project_name = manifest.project_name();

        MowsConfig::with_locked(|config| {
            if config.update_manifest_path(&project_name, None, &relative_path) {
                info!("Updated config with new manifest path");
            }
            Ok(())
        })?;
    }

    info!("Update completed successfully");
    if manifest_moved {
        println!("cd {}", new_manifest_dir.display());
    }

    Ok(())
}

/// Find the repository root by looking for .git directory
fn find_repo_root(start: &Path) -> Result<PathBuf> {
    let mut current = start.to_path_buf();

    loop {
        if current.join(".git").exists() {
            return Ok(current);
        }

        if !current.pop() {
            return Err(MowsError::Git("Not in a git repository".to_string()));
        }
    }
}

/// The project's base values file, as the renderer resolves it
/// ([`resolve_base_values`]); `update` needs one to merge into.
fn find_values_file(dir: &Path, manifest: &MowsManifest) -> Result<PathBuf> {
    resolve_base_values(dir, manifest)?
        .path
        .ok_or_else(|| MowsError::path(dir, "No values file found"))
}

/// Backup a file's content
fn backup_file(dir: &Path, name: &str) -> Result<String> {
    let path = dir.join(name);
    fs::read_to_string(&path)
        .io_context(format!("Failed to backup {}", name))
}

/// Pull latest changes from git
fn git_pull(repo_root: &Path) -> Result<()> {
    info!("Pulling latest changes...");

    let output = Command::new("git")
        .args(["pull", "--ff-only"])
        .current_dir(repo_root)
        .output()
        .map_err(|e| MowsError::command("git pull", e.to_string()))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(MowsError::Git(format!(
            "git pull failed: {}\nTry resolving conflicts manually.",
            stderr.trim()
        )));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    debug!("git pull output: {}", stdout);

    Ok(())
}

/// Merge values: keep existing keys, add new ones, comment out removed ones
fn merge_values(old_content: &str, new_content: &str) -> Result<String> {
    // Detect indentation from the existing file, default to 4 spaces
    let indent = serde_yaml_neo::detect_indentation(old_content)
        .ok()
        .flatten()
        .map(|i| i.spaces())
        .unwrap_or(4);

    let old_value: serde_yaml_neo::Value = serde_yaml_neo::from_str(old_content)
        .map_err(|e| MowsError::yaml_parse("old values", e))?;
    let new_value: serde_yaml_neo::Value = serde_yaml_neo::from_str(new_content)
        .map_err(|e| MowsError::yaml_parse("new values", e))?;

    // Collect all keys from both files
    let old_keys = collect_keys(&old_value, "");
    let new_keys = collect_keys(&new_value, "");

    // Find keys that are in old but not in new (deprecated)
    let deprecated_keys: HashSet<_> = old_keys.difference(&new_keys).collect();

    // Merge: new as base, override with old values
    let merged = merge_yaml_values(new_value, old_value.clone());

    // Serialize with proper indentation (native support in serde-yaml-neo)
    let mut output = serde_yaml_neo::to_string_with_indent(&merged, indent)?;

    // Add deprecated keys as comments at the end
    if !deprecated_keys.is_empty() {
        output.push_str("\n# The following keys are no longer used in the new version:\n");
        for key in deprecated_keys {
            if let Some(value) = get_value_at_path(&old_value, key) {
                let value_str = serde_yaml_neo::to_string(&value).unwrap_or_default();
                for line in value_str.lines() {
                    output.push_str(&format!("# {}: {}\n", key, line.trim()));
                }
            }
        }
    }

    Ok(output)
}

/// Collect all leaf keys from a YAML value with dot notation
fn collect_keys(value: &serde_yaml_neo::Value, prefix: &str) -> HashSet<String> {
    let mut keys = HashSet::new();

    match value {
        serde_yaml_neo::Value::Mapping(map) => {
            for (k, v) in map {
                let key_str = k.as_str().unwrap_or("");
                let full_key = if prefix.is_empty() {
                    key_str.to_string()
                } else {
                    format!("{}.{}", prefix, key_str)
                };

                if v.is_mapping() {
                    keys.extend(collect_keys(v, &full_key));
                } else {
                    keys.insert(full_key);
                }
            }
        }
        _ => {
            if !prefix.is_empty() {
                keys.insert(prefix.to_string());
            }
        }
    }

    keys
}

/// Get value at a dot-notation path
fn get_value_at_path<'a>(value: &'a serde_yaml_neo::Value, path: &str) -> Option<&'a serde_yaml_neo::Value> {
    let mut current = value;

    for part in path.split('.') {
        current = current.get(part)?;
    }

    Some(current)
}

/// Deep merge YAML values: new_base with old_override taking precedence
fn merge_yaml_values(
    new_base: serde_yaml_neo::Value,
    old_override: serde_yaml_neo::Value,
) -> serde_yaml_neo::Value {
    match (new_base, old_override) {
        (serde_yaml_neo::Value::Mapping(mut new_map), serde_yaml_neo::Value::Mapping(old_map)) => {
            for (k, old_v) in old_map {
                if let Some(new_v) = new_map.remove(&k) {
                    // Key exists in both - merge recursively
                    new_map.insert(k, merge_yaml_values(new_v, old_v));
                } else {
                    // Key only in old - it will be handled as deprecated
                    // Don't include it in the merged output
                }
            }
            serde_yaml_neo::Value::Mapping(new_map)
        }
        // For non-mappings, prefer old value
        (_, old) => old,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_merge_values_preserves_existing() {
        let old = r#"
hostname: my-custom-host.com
port: 9000
debug: true
"#;
        let new = r#"
hostname: example.com
port: 8080
newOption: default
"#;

        let merged = merge_values(old, new).unwrap();

        // Should preserve old values
        assert!(merged.contains("my-custom-host.com"));
        assert!(merged.contains("9000"));

        // Should include new keys
        assert!(merged.contains("newOption"));

        // Should comment out deprecated keys
        assert!(merged.contains("# debug:"));
    }

    #[test]
    fn test_merge_values_nested() {
        let old = r#"
services:
  web:
    port: 3000
    replicas: 3
"#;
        let new = r#"
services:
  web:
    port: 8080
    memory: 512m
"#;

        let merged = merge_values(old, new).unwrap();

        // Should preserve nested old values
        assert!(merged.contains("3000") || merged.contains("port: 3000"));

        // Should include new nested keys
        assert!(merged.contains("memory"));
    }

    #[test]
    fn test_find_values_file_follows_the_renderers_base() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("values.yaml"), "a: 1").unwrap();
        fs::create_dir_all(dir.path().join("values")).unwrap();
        fs::write(dir.path().join("values/base.yaml"), "a: 2").unwrap();
        let parse = |yaml: &str| -> MowsManifest { serde_yaml_neo::from_str(yaml).unwrap() };

        // manifestVersion 0.1: valuesFilePath is inert, update merges into
        // values.yaml exactly as it always did (the file 0.1 operators edit).
        let legacy = parse(
            "manifestVersion: '0.1'\nmetadata:\n  name: t\nspec:\n  compose:\n    valuesFilePath: values/base.yaml\n",
        );
        assert_eq!(find_values_file(dir.path(), &legacy).unwrap(), dir.path().join("values.yaml"));

        // 0.2+: the configured file is the base, so it is what update merges.
        let current = parse(
            "manifestVersion: '0.2'\nmetadata:\n  name: t\nspec:\n  compose:\n    valuesFilePath: values/base.yaml\n",
        );
        assert_eq!(
            find_values_file(dir.path(), &current).unwrap(),
            dir.path().join("values/base.yaml")
        );

        let unset = parse("manifestVersion: '0.1'\nmetadata:\n  name: t\n");
        assert_eq!(find_values_file(dir.path(), &unset).unwrap(), dir.path().join("values.yaml"));

        let empty = tempfile::tempdir().unwrap();
        assert!(find_values_file(empty.path(), &unset).is_err());
    }

    #[test]
    fn test_collect_keys() {
        let value: serde_yaml_neo::Value = serde_yaml_neo::from_str(
            r#"
a: 1
b:
  c: 2
  d:
    e: 3
"#,
        )
        .unwrap();

        let keys = collect_keys(&value, "");
        assert!(keys.contains("a"));
        assert!(keys.contains("b.c"));
        assert!(keys.contains("b.d.e"));
    }
}
