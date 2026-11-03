# Commands Reference

Complete reference for all `mows package-manager compose` commands. All compose commands can also be run via the `mpm` shorthand (e.g., `mpm compose up`).

## mows package-manager compose up

Render templates and deploy the application.

```bash
mows package-manager compose up    # or: mpm compose up
```

**What it does:**
1. Finds `mows-manifest.yaml` in current directory or parent directories
2. Clears `results/` directory (preserving `generated-secrets.env`)
3. Renders `templates/generated-secrets.env` with merge logic
4. Copies `provided-secrets.env` to `results/`
5. Renders all files in `templates/config/` to `results/config/`
6. Renders `templates/docker-compose.yaml` with label flattening
7. Sets up `data/` directory symlink
8. Renders `templates/admin-infos.yaml` (if present)
9. Runs pre-deployment checks (Traefik, volumes, etc.)
10. Executes: `docker compose -p PROJECT_NAME --project-directory results/ up --build -d --remove-orphans`
11. Runs post-deployment health checks

**Implicit behaviors:**
- Docker must be installed and running
- Env files are automatically passed: `--env-file results/generated-secrets.env --env-file results/provided-secrets.env`
- Build context paths are relative to `results/` directory

### Environment overlays (`--values`)

```bash
mpm compose up --values values/production.yaml
mpm compose up --values values/production.yaml --values values/site-overrides.yaml
mpm compose up --values values/development.yaml --values-reset   # switch environment
```

**Base values file:** the first of `values.yaml`, `values.yml`, `values.json`
in the manifest directory. From `manifestVersion: "0.2"` on,
`spec.compose.valuesFilePath` (relative to the manifest directory) selects the
base instead; it must name a COMPLETE values file, and a configured path that
does not exist is an error, never a silent fallback. Under
`manifestVersion: "0.1"` the key is inert, as it always was — mpm prints a
warning when it names a file other than the base in use.

Each overlay is deep-merged onto the base, in the order given (later wins):

| Base | Overlay | Result |
|---|---|---|
| mapping | mapping | merged key by key, recursively |
| anything | scalar, sequence or `null` | the overlay value replaces it (lists are **not** concatenated) |

`null` **sets** a key to null; it never deletes it. A null value is false in
`if` and renders through `default`, the usual "off". (Deleting is not offered:
templates read keys directly, and a missing key fails the render with
`no field …`.)

- `--values` paths resolve against the **current directory**; every file must
  exist, and docker compose files (`docker-compose*.y*ml`, `compose*.y*ml`) are
  rejected. There is no `-f` short form: to docker compose `-f` means "compose
  file".
- Every render prints the selection, unconditionally:
  `values: values.yaml + values/production.yaml (--values)`.
- A key an overlay sets that the values before it do not have is printed as a
  `warning:` — a template can only read keys the base declares, so it is almost
  always a typo that would otherwise silently do nothing.
- The selection is recorded in `.results/.mows-values.yaml`. A later render
  with a different selection (other overlays, other order, or none) is
  **refused** before anything is rendered, naming both selections; pass
  `--values-reset` to switch deliberately. A `.results` without the record
  (first render, or rendered by an older mpm) accepts any selection.
- With `--watch`, the overlay files are watched too and re-merged on every
  re-deploy.
- `compose secrets regenerate` accepts the same `--values` and refuses a
  selection that differs from the recorded one before clearing any secret
  (switching environments is a deploy: `compose up --values-reset`).

## mows package-manager compose init

Initialize a new compose project.

```bash
# Use git repo name as project name
mows package-manager compose init    # or: mpm compose init

# Specify a custom project name
mows package-manager compose init my-project
```

**What it does:**
1. Determines project name (from argument or git remote/directory name)
2. Scans repository for Dockerfiles
3. Creates `deployment/` directory structure
4. Generates `mows-manifest.yaml` with project name
5. Generates `values.yaml` with detected services
6. Generates `templates/docker-compose.yaml` with service templates
7. Creates placeholder secret files
8. Registers project in global config (`~/.config/mows.cloud/mows.yaml`)

**Auto-detection:**
When Dockerfiles are found, generates appropriate service definitions:

```
# If found: server/Dockerfile, web/Dockerfile
# Generates values.yaml:
services:
  server:
    build:
      enabled: true
      context: ../../server
      dockerfile: Dockerfile
  web:
    build:
      enabled: true
      context: ../../web
      dockerfile: Dockerfile
```

**Skipped directories:** `.git`, `node_modules`, `target`, `vendor`, `dist`, `build`, `deployment`

## mows package-manager compose install

Install a project from a git repository.

```bash
# Install to current directory
mows package-manager compose install https://github.com/user/project.git
# or: mpm compose install https://github.com/user/project.git

# Install to specific directory
mows package-manager compose install https://github.com/user/project.git --target /path/to/install
```

**What it does:**
1. Validates URL (rejects dangerous characters, `file://` URLs)
2. Clones repository with shallow clone (`--depth 1`)
3. Removes `.git` directory (no history)
4. Searches for `mows-manifest.yaml` in repository
5. Registers project in global config

**Supported URL formats:**
- `https://github.com/user/repo.git`
- `git@github.com:user/repo.git`
- `ssh://git@github.com/user/repo.git`

**Output:** Prints `cd <path>` instruction for easy navigation.

## mows package-manager compose update

Update an installed project to the latest version.

```bash
mows package-manager compose update    # or: mpm compose update
```

**What it does:**
1. Pulls latest changes from git remote
2. Finds new manifest location (in case it moved)
3. Merges new `values.yaml` with existing values:
   - Existing values take precedence
   - New keys are added
   - Removed keys are commented out with a note
4. Preserves `generated-secrets.env` and `provided-secrets.env`
5. Updates global config if manifest path changed

## mows package-manager compose cd

Get the path to a project's manifest directory.

```bash
# Get path to project
mows package-manager compose cd my-project

# Use with cd command
cd $(mows package-manager compose cd my-project)

# When multiple instances exist
mows package-manager compose cd my-project --instance production

# Or using the mpm shorthand:
cd $(mpm compose cd my-project)
```

**Behavior:**
- Returns absolute path to the directory containing `mows-manifest.yaml`
- If multiple instances of a project exist, you must specify `--instance`
- Errors if project not found in config

## mows package-manager compose secrets regenerate

Regenerate generated secrets.

```bash
# Regenerate all secrets
mows package-manager compose secrets regenerate
# or: mpm compose secrets regenerate

# Regenerate a specific secret
mows package-manager compose secrets regenerate DB_PASSWORD
```

**What it does:**
1. Reads `results/generated-secrets.env`
2. Clears specified secret value(s) to empty
3. Re-runs the generation template
4. New values are generated for empty keys

**Use cases:**
- Password rotation
- Compromised secret replacement
- Reset to new random values

## mows package-manager compose [passthrough]

Any unrecognized command is passed to `docker compose` with project context.

```bash
# These are passed through to docker compose:
mows package-manager compose logs         # or: mpm compose logs
mows package-manager compose logs -f web
mows package-manager compose ps
mows package-manager compose stop
mows package-manager compose down
mows package-manager compose exec web bash
mows package-manager compose restart web
```

**Automatic arguments added:**
- `--project-directory results/`
- `-f results/docker-compose.yaml` (or `.yml`)
- `-p PROJECT_NAME`
- `--env-file results/generated-secrets.env` (if exists)
- `--env-file results/provided-secrets.env` (if exists)

**Examples:**
```bash
# View logs
mows package-manager compose logs -f

# Execute command in container
mows package-manager compose exec web sh

# Stop all services
mows package-manager compose stop

# Remove everything
mows package-manager compose down -v
```

## Global Options

Available on all commands:

| Option | Description |
|--------|-------------|
| `-V, --verbose` | Enable debug logging |

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `MOWS_CONFIG_PATH` | Override config file location | `~/.config/mows.cloud/mows.yaml` |
| `MPM_CONFIG_PATH` | Legacy override (fallback) | `~/.config/mows.cloud/mows.yaml` |

## Exit Codes

| Code | Meaning |
|------|---------|
| 0 | Success |
| 1 | General error (config, template, I/O) |
| Non-zero | Docker compose exit code (for passthrough commands) |
