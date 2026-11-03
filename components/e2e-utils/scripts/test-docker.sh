#!/usr/bin/env bash
# Run the package's self-tests in the official Playwright image whose browser
# build matches the pinned @playwright/test version (reproducible, no host
# browser needed). Installs dependencies from the lockfile inside the
# container into a throwaway copy, so the host node_modules are not touched.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
version="$(node -p "require('${here}/package.json').devDependencies['@playwright/test']")"
pnpm_version="9.15.9"

exec docker run --rm --init --ipc=host \
    --user "$(id -u):$(id -g)" \
    -e HOME=/tmp/home -e CI=1 \
    -v "${here}:/src:ro" \
    "mcr.microsoft.com/playwright:v${version}-noble" \
    bash -euo pipefail -c "
        mkdir -p /tmp/home /tmp/work
        cd /src
        tar --exclude=./node_modules --exclude=./dist --exclude=./test-results --exclude=./playwright-report -cf - . | tar -xf - -C /tmp/work
        cd /tmp/work
        npx --yes pnpm@${pnpm_version} install --frozen-lockfile
        npx --yes pnpm@${pnpm_version} run build
        npx --yes pnpm@${pnpm_version} run typecheck
        npx playwright test
    "
