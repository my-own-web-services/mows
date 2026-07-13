# DevTools Modal (Finding 175 — build it out)

**Decision (user, 2026-07-05):** The DevTools modal SHALL exist — a developer-facing
modal opened via `OPEN_DEV_TOOLS` / PrimaryMenu "Developer Tools". Content: things
mainly relevant to developers.

## Existing wiring (all already shipped, modal itself missing)

- `CoreActionIds.OPEN_DEV_TOOLS` → `changeActiveModal(CoreModalTypes.devTools)`
  (`lib/lib/mowsContext/coreActions.ts:204-216`)
- `CoreModalTypes.devTools` (`coreActions.ts:37`)
- PrimaryMenu entry `primaryMenu.developerTools` + command-palette action
- Orphaned translation sections in `lib/lib/languages.ts` + `languages/en-US|de/default.ts`:
  `devPanel.tasks.*`, `devPanel.apiTests.*` (incl. `runMode.sequential|parallel`),
  `devPanel.status.{idle,running,success,error}`, `devTools.{title,description}`
  — these define the intended feature set: **Tasks, API Tests, Logging config**.
- `settings/loggingConfig/LoggingConfig.tsx` already exists (default level + file filters).

## v1 design

- `DevToolsConfig` = `{ tasks?: DevToolsRunnable[], apiTests?: DevToolsRunnable[] }`,
  `DevToolsRunnable` = `{ id, name, description?, run: () => void | Promise<void> }`.
  Registered app-side via new optional `MowsProvider` prop `devTools` (pattern:
  `appSettings`, `MowsContext.tsx:887`), exposed through context.
- New component `lib/components/appShell/devTools/DevToolsPanel.tsx`:
  sections Tasks / API Tests / Logging (mounts `LoggingConfig`); search per
  section, Run All, per-item run + status badge (idle/running/success/error),
  API-test run mode sequential|parallel; empty states with registration hint.
  Task/test `name`/`description` are dev-facing → not translated (like action ids).
- `ModalHandler` registers `CoreModalTypes.devTools` (settings-modal pattern,
  wide + scrollable). Apps can replace it via `extraModals` (spread wins).
- Fix i18n concatenation antipattern in the orphaned keys
  (`noTasksFound`/`tasksCount`/`noTestsFound`/`testsCount` → `{token}` sentences).
- Export from `lib/main.ts`; full DocPage under `src/examples/devToolsPanel/`;
  co-located tests; ModalHandler test for the new case.

## Status

- [x] Implementation (Opus agent): DevToolsPanel + ModalHandler entry + MowsProvider
      `devTools` prop + 11 tests + full DocPage (10 behaviour entries) + EN/DE strings
- [x] PrimaryMenu "Developer Tools" item added (consumes the orphaned
      `primaryMenu.developerTools` key) + test + DocPage behaviour entry (done inline)
- [x] Visual verification on :20094 via DOM measurement: DocPage renders all
      sections; live run Bereit→Läuft→Erfolgreich; modal opens via
      PrimaryMenu → Entwicklerwerkzeuge (title/description/empty states/logging
      correct, geometry matches the settings-modal pattern, Escape closes)
- [x] Found + fixed en route: docs site crashed at "/" — `GROUP_ICONS` in
      src/App.tsx was missing the `utils` group (wave-2 ErrorBoundary DocPage);
      undefined icon component = React render crash. Root cause class: bare
      `tsc --noEmit` checks NOTHING (solution-style tsconfig, files: []) and
      tsconfig.app (src/ + lib tests) was never gated.
- [x] Gate hardened: `typecheck` script now checks tsconfig.lib AND
      tsconfig.app (CI + prepublishOnly inherit it)
- [x] 47 accumulated app-project type errors fixed (Opus agent) — no
      suppressions; incl. 2 real component bugs (Image360Viewer setState,
      LocationPicker marker narrowing) and 1 wrong example (Reorderable
      treated fromIndices: number[] as a single number); 54 testLine refs
      re-synced across 9 DocPages
- [x] Final gates green, independently verified 2026-07-05: lint exit 0,
      `pnpm run typecheck` (lib + app) exit 0, vitest 4481/4481 (172 files),
      build + build:site green, yalc pushed to all consumers
