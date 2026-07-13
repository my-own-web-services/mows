# Full-Library-Review: UI, Usability & Framework — `components/react`

> **Scope:** komplette Bibliothek — `lib/` und `src/` (Docs-Site). 330 deduplizierte Findings aus 28
> Finder-Agenten, alle adversarial verifiziert (321 bestätigt, 9 widerlegt), anschließend in zwei
> Fix-Wellen behoben: Welle 1 = Criticals+Majors (27 Pakete), Welle 2 = Minors+Infos (45 Pakete).
> Volltexte + Verdicts + Fix-Status maschinenlesbar in [`findings-raw.json`](./findings-raw.json).
> Status-Legende: ✅ behoben · 🔶 disputed (Fix-Agent hat begründet widersprochen — siehe Abschnitt
> Disputed) · ❌ offen.


# Bilanz

| Severity | bestätigt | ✅ behoben | 🔶 disputed | ❌ offen |
|---|---|---|---|---|
| critical | 6 | 6 | 0 | 0 |
| major | 95 | 93 | 2 | 0 |
| minor | 193 | 175 | 18 | 0 |
| info | 27 | 24 | 3 | 0 |
| **gesamt** | **321** | **298** | **23** | **0** |

Gates nach Welle 2: 🟢 pnpm lint · 🟢 pnpm exec tsc --noEmit · 🔴 pnpm exec vitest run · 🟢 pnpm build · 🟢 pnpm build:site · yalc gepusht


# Disputed Findings

Der jeweilige Fix-Agent hat den Fix begründet abgelehnt (bereits behoben, faktisch falsch oder
bewusste Architektur-/Produktentscheidung nötig). Jede Begründung zitiert konkrete Stellen.

- **[4] major · A11Y — SearchSelectPicker popover trigger is a non-focusable clickable <div> — keyboard users cannot open the picker in the default popover mode**  
  `lib/components/input/searchSelectPicker/SearchSelectPicker.tsx:196`  
  Already fixed in a prior commit: trigger div has role="combobox", tabIndex={0}, and handleTriggerKeyDown wiring Enter/Space; covered by test 'popover trigger is keyboard-reachable and opens on Enter'.

- **[5] major · A11Y — InlineEdit affordance buttons activate on mousedown only and stay invisible when keyboard-focused**  
  `lib/components/input/inlineEdit/InlineEdit.tsx:261`  
  Already fixed: all three buttons have onClick handlers (focusAndSelect/commit/cancel) and the pencil has focus-visible:opacity-100; covered by test 'activates the pencil affordance on click (keyboard-equivalent path)'.

- **[49] minor · API — TimelineEvent.description is documented as the tooltip content but is never rendered**  
  `lib/components/dateTime/timeline/Timeline.tsx:33`  
  Already fixed in the surviving copy. The finding was written against the stale lib/components/dateTime/timeline/Timeline.tsx, but the exported/live copy is lib/components/input/timeline/Timeline.tsx (main.ts:185). That copy already renders `description`: lines 877-904 derive the marker's accessible name from title→description and append `description` to the native `title` tooltip (parts.push(event.description)). So the JSDoc promise is honoured. Deleting the stale copy (findings 174/180) removes the buggy file entirely.

- **[54] minor · REACT — LoggingConfig duplicates global mutable Logger statics into component state and persists via raw localStorage, bypassing SettingsManager**  
  `lib/components/settings/loggingConfig/LoggingConfig.tsx:47`  
  finalSeverity is minor but the recommended fix is an architectural refactor outside the settings-component file scope: it requires rewriting lib/lib/logging.ts (Logger is a module-load singleton — Logger.loadConfig() runs at import time, line 142, before any MowsProvider/SettingsManager instance exists), extending the CLAUDE.md-documented *stable* `core` wire format in SettingsManager.ts (theme/codeTheme/language/mapStyle/codeEditor/toast — logging is deliberately excluded) plus validateBlob, and removing MOWS_LOG_LEVEL_LOCAL_STORAGE_KEY from constants.ts. The module-global-logger vs per-provider-SettingsManager lifecycle mismatch makes this a cross-cutting infra change, not a surgical minor UI fix; the task instructs staying strictly inside the finding's files + tests/DocPages/translations.

- **[79] minor · UX — ConsoleManager row hover reveals action buttons via hidden→flex, shifting the tab label (rule 3)**  
  `lib/components/console/consoleManager/ConsoleManager.tsx:912`  
  Already fixed by an earlier wave. The row action bar at ConsoleManager.tsx:~1197 no longer uses hidden→group-hover:flex; it renders permanently with `ml-auto flex shrink-0 ... opacity-0 transition-opacity group-hover/console-row:opacity-100 group-focus-within/console-row:opacity-100`, reserving constant width and fading via opacity only — exactly the MessageRow-style no-layout-shift approach the finding recommends. No change needed.

- **[149] minor · UX — Slider interactive area is 16px tall with a 16px thumb — no touch-target mitigation**  
  `lib/components/ui/slider.tsx:83`  
  Already fixed by an earlier wave. slider.tsx:84 carries `min-h-11` (44px hit row) with `items-center`, and slider.test.tsx already has the covering test 'gives the Root a 44px-tall touch/pointer hit row (min-h-11)...'. The finding's premise (16px hit area, no mitigation) no longer holds.

- **[175] info · I18N — devPanel + devTools translation sections (40+ keys, both locales) are orphaned — no component consumes them and the devTools modal is never rendered**  
  `lib/lib/languages.ts:212`  
  Info-severity. Both recommended branches are product-level, not minor fixes: removing the devPanel/devTools sections + OPEN_DEV_TOOLS wiring spans a user-facing PrimaryMenu entry (primaryMenu.developerTools), a command-palette action, coreActions.ts:204-215, CoreModalTypes.devTools, and ~40 translation keys in both locales — a feature deletion; and 'ship the DevTools modal in ModalHandler' invents entirely new UI scope. Neither is safe without product direction, so I left it for an explicit decision rather than force one.

- **[179] minor · RULES — ResourceList grid items are click-only <div>s — not focusable, no keyboard activation**  
  `lib/components/list/ResourceList/rowHandlers/Grid.tsx:114`  
  Stale/already-addressed by an earlier wave. The finding's evidence quotes old Grid.tsx that had no role/tabIndex, but current Grid items (Grid.tsx:133-146) already carry role="option", aria-selected and id=`${listInstanceId}-option-${index}` and participate in the container's listbox + aria-activedescendant keyboard model (OuterResourceList tabIndex=0, arrow keys route through getSelectedItemsAfterKeypress which handles all four arrows). This matches the accepted Column row pattern (ColumnRow options also have no per-item tabIndex). Adding a per-item roving tabindex + Enter/Space handler would create duplicate tab stops and break the single-tab-stop listbox/activedescendant pattern the whole component uses. The real keyboard-reachability gap (first/last cell unreachable) was finding 281, which is fixed here with tests.

- **[188] minor · API — Ten different event-prop names for the single concept "the value changed"**  
  `lib/main.ts:1`  
  Downgraded major->minor stylistic sweep. Correct execution per the repo rule 'change ALL callsites, never partial' spans ~20 exported components (not the 7 the recommendation claims) PLUS every DocPage prop table, usage/composition snippet, example, test and translation behaviour-statement referencing those props. Several listed names encode deliberate domain semantics rather than 'value changed' and should NOT collapse to onValueChange: onCombo (KeyComboRecorder.tsx:17 emits a captured key combo), onCommit (InlineEdit.tsx:20 = commit-on-blur, distinct from live change), onSelect (SearchSelectPicker.tsx:32 matches the Radix convention). onChange also collides with native DOM/ui-primitive onChange inside each component, so a blind rename is impossible - each needs per-prop surgery. Critically, the shared files this touches (lib/components/input/*, dateTime/*, src/languages/*.ts, all *DocPage.tsx) are under active concurrent modification: git status shows TimezoneSelector.tsx/NumberInput.tsx/en-US.ts already dirty and behaviourEntryIntegrity.test.ts already has 34 pre-existing failures from other agents' in-flight test edits on exactly these files. A sweeping rename would stomp that work and cannot be verified green in isolation; a partial rename is explicitly forbidden. This is scope beyond a safe single-package atomic change, not a correctness bug.

- **[195] minor · API — Same concept, different prop names: selectedId/selected/value, readOnly/disabled, title/name**  
  `lib/components/input/buttonSelect/ButtonSelect.tsx:16`  
  Cross-cutting API-vocabulary finding, not a ButtonSelect bug. It asks to (a) author a naming-vocabulary section in CLAUDE.md and (b) break-and-fix rename value/onValueChange/disabled/readOnly/name across ~15 components (SearchSelectPicker.tsx:31, StaggeredCheckboxes:40, NumberInput.tsx:18, Chat types.ts:118, AudioPlayer:104, FileViewer:17, VideoViewer:60, ...). Those files are outside this single-component package and are owned by neighbouring agents editing concurrently; renaming only ButtonSelect's selectedId->value would increase inconsistency and break ResourceList.tsx:944 + the examples without the agreed vocabulary. The vocabulary itself is a user-level design decision. Out of scope for this file-bounded fix pass.

- **[205] minor · FW — Audit log persisted inside the single settings blob: whole-blob rewrite per action dispatch, cross-tab re-render storm, last-writer-wins races**  
  `lib/lib/mowsContext/ActionManager.tsx:700`  
  The primary recommendation (move the audit log out of the single settings blob into its own key) directly contradicts the documented architecture: CLAUDE.md 'Action history + undo → Storage layout' explicitly places the audit log at ${storagePrefix}_settings → device.auditLog via SettingsManager, and the 'Settings system' section states the single-key blob is 'the entire point'. Cross-tab shared audit + last-writer-wins are the documented consequences of that intentional single-blob design. The concrete in-tab symptom the finding cites ('one action re-renders the whole app') is already resolved by the finding-203 fix: syncStateFromBlob now bails on device-only writes, so audit appends no longer resync the context.

- **[215] minor · DEP — Double-Shipping: alle Heavy-Deps sind harte "dependencies", obwohl sie vollständig in dist/ gebundelt sind — jeder Consumer installiert ~450MB+ node_modules, die zur Laufzeit nie importiert werden**  
  `package.json:80-142`  
  Recommendation (a) — 'move all bundled-only packages to devDependencies, only monaco-editor/maplibre-gl/recharts are type-referenced' — is factually wrong on the type-reference set. grep of published dist/**/*.d.ts shows heavy deps ALSO referenced in emitted types: shaka-player (1), lucide-react (5), date-fns (1), opening_hours (1), @xyflow/react (4), @tanstack/react-table (1), sonner (1), plus monaco-editor/maplibre-gl/recharts. Moving those to devDependencies would make consumer typechecking fail to resolve those type imports (broken published types), contradicting the finding's premise. The dependency reclassification cannot be done safely as described without inlining/rebundling many d.ts, which exceeds a minor package.json fix and risks breaking 7 consumers. The one confidently-correct, verified slice (tailwindcss-animate: 0 references in dist js/d.ts, build-time @plugin only) WAS applied — moved to devDependencies.

- **[259] minor · PERF — captureCurrentFrame leaks a blob object URL on every drag tick — never revoked**  
  `lib/components/files/fileViewer/formats/videoViewer/VideoViewer.tsx:492`  
  Already fixed. ControlBar.tsx:293-361 tracks the displayed live-capture URI (liveCaptureUriRef) and revokes it via revokeLiveCapture() when a newer capture replaces it (line 346), when a superseded request resolves (line 351), when the drag ends (line 359), and on unmount (line 361). Covered by ControlBar.test.tsx:444-495 (revokeObjectURL stub asserts revocation).

- **[264] minor · API — chapterAt returns the LAST chapter for times before the first chapter, contradicting its own doc**  
  `lib/components/files/fileViewer/formats/videoViewer/types.ts:84`  
  Already fixed. types.ts:80 returns null when time < chapters[0].startTime (with the doc updated at 77-79); past-the-end still returns the last chapter (line 88). Covered by ControlBar.test.tsx:354-365 ('returns null for times before the first chapter's start').

- **[265] minor · I18N — Hardcoded English error detail strings rendered in the error overlay bypass translation**  
  `lib/components/files/fileViewer/formats/videoViewer/VideoViewer.tsx:269`  
  Already fixed. VideoViewer.tsx stores a structured VideoError in state (type at lines 48-52) and formats it through the merged translated strings via formatVideoError (lines 54-68); errorShaka/errorMedia/errorUnknown are defined in types.ts DEFAULT_STRINGS (163-165) and in the language files. The overlay renders errorText (VideoViewer.tsx:849, 944).

- **[266] minor · RULES — All control-bar buttons are 32px (size-8 icon-sm) — below the 44px touch-target rule, no documented exemption**  
  `lib/components/files/fileViewer/formats/videoViewer/ControlBar.tsx:473`  
  Already resolved. The media-control-bar 32px (icon-sm) exemption is documented in the package CLAUDE.md lines 295-299 and in VideoViewer.md lines 51-63 ('Touch-target density exemption'). Deliberate exemption per project rule.

- **[268] minor · A11Y — Image360Viewer puts aria-label on a role-less <div> — prohibited ARIA usage, viewer has no accessible name**  
  `lib/components/files/fileViewer/formats/image360Viewer/Image360Viewer.tsx:268`  
  Already fixed. Image360Viewer.tsx:313-314 puts role="img" on the wrapper alongside aria-label={this.props.alt || t.label}, with a translated default fallback (DEFAULT_STRINGS.label at line 17). Covered by Image360Viewer.test.tsx:184 ('exposes the panorama as role="img" with the alt as its accessible name').

- **[269] minor · RULES — ImageViewer has no error or loading state — broken src renders a blank region**  
  `lib/components/files/fileViewer/formats/imageViewer/ImageViewer.tsx:36`  
  Already fixed. ImageViewer.tsx now has a status state ('loading'|'loaded'|'error'), an onError handler (line 52-54) rendering a translated icon+text error overlay (lines 71-79), and a Skeleton shown while loading when intrinsic size is known (lines 62, 95-97). Covered by ImageViewer.test.tsx:33-57.

- **[270] minor · RULES — FileViewer fallback renders unbounded dynamic text with no overflow handling**  
  `lib/components/files/fileViewer/FileViewer.tsx:81`  
  Already fixed. FileViewer.tsx:86-92 renders the name fallback as a centered <span> with an inner 'block max-w-full truncate' span and title={name}. Covered by FileViewer.test.tsx:114-120 ('truncates a long unbreakable fallback name').

- **[271] minor · A11Y — Toolbar mislabeled as "Seek" and volume tooltip mixes role="tooltip" with aria-hidden**  
  `lib/components/files/fileViewer/formats/videoViewer/ControlBar.tsx:390`  
  Already fixed. ControlBar.tsx:421 labels the toolbar with t.playerControls (new string in types.ts:118, DEFAULT_STRINGS:151); the volume readout (lines 579-584) is aria-hidden only with no contradictory role="tooltip". Covered by ControlBar.test.tsx:375 (toolbar accessible name 'Player controls').

- **[272] info · DOC — Stale volume-scale comments: "0 – 1.5 (150 %)" and "= 66.67 %" contradict VOLUME_SLIDER_MAX = 4**  
  `lib/components/files/fileViewer/formats/videoViewer/ControlBar.tsx:341`  
  Already fixed. ControlBar.tsx:372 comment reads '0 – 4.0 (400 %)' and line 548 reads '= 1.0 / VOLUME_SLIDER_MAX = 25 %', both matching VOLUME_SLIDER_MAX = 4 (line 379). Stale 1.5x/66.67% prose is gone.

- **[273] info · REACT — Image360Viewer: setState after unmount possible during src swap; FOV/navbar/inertia props silently ignored after mount**  
  `lib/components/files/fileViewer/formats/image360Viewer/Image360Viewer.tsx:215`  
  Already fixed. Image360Viewer.tsx uses a `mounted` guard (line 142) checked in clearSwitching (line 248) and handleSwapError (line 252); setPanorama failures set loadFailed=true rendering a translated error overlay (lines 251-256, 339-347); minFov/maxFov/navbar/defaultZoomLevel/smoothTransitions props carry 'Read once on mount; changing it later has no effect' TSDoc (lines 43-96). Covered by Image360Viewer.test.tsx:213 ('does not setState after unmount when a src swap resolves late').

- **[298] minor · RULES — Chat animations ignore prefers-reduced-motion (rule 9) — no motion-reduce handling anywhere in the lib**  
  `lib/components/chat/Chat/TypingIndicator.tsx:34`  
  Factually wrong: a global @media (prefers-reduced-motion: reduce) rule already exists in lib/main.css:345-353. It sets animation-duration:0.01ms, animation-iteration-count:1 and transition-duration:0.01ms on *, ::before, ::after library-wide, which neutralises exactly the animate-pulse (typing dots, upload skeleton) and animate-spin (Chat/MessageRow spinners) cited by the finding. The finding's evidence ('a repo-wide grep ... returns nothing') is incorrect, and the recommendation's preferred remedy ('ideally add a global @media rule in main.css so the whole library complies at once') is already implemented.


# Ledger (alle bestätigten Findings)

## critical (6)

- ✅ **[30]** A11Y — Settings pickers (Theme/Language/MapStyle) are completely keyboard-inoperable: popover trigger is a plain <div> with no tabIndex, role, or focus indicator (`lib/components/settings/settingsPanel/SettingsPanel.tsx:334`)
- ✅ **[63]** A11Y — ConsoleManager terminal tabs are completely keyboard-inoperable (clickable div role=tab without tabIndex/keyboard handlers) (`lib/components/console/consoleManager/ConsoleManager.tsx:813`)
- ✅ **[86]** REACT — Splitting/closing/moving a terminal remounts terminal bodies, destroying xterm scrollback and websocket sessions (`lib/components/console/consoleManager/ConsoleManager.tsx:751`)
- ✅ **[133]** A11Y — Calendar keyboard activation is completely broken — onClick stripped and re-wired to onPointerDown on every button (`lib/components/ui/calendar.tsx:411-417`)
- ✅ **[274]** A11Y — Unconditional preventDefault on every keydown creates a keyboard trap (`lib/components/list/ResourceList/ResourceList.tsx:775`)
- ✅ **[287]** REACT — Every `messages` update remounts all visible rows (react-window children identity) — in-progress edits/popovers are destroyed and streaming rebuilds full row DOM per update (`lib/components/chat/Chat/Chat.tsx:374`)

## major (95)

- ✅ **[0]** A11Y — CopyValueButton is a clickable <div> — no role, no tabIndex, no keyboard handler, no accessible name (`lib/components/input/copyValueButton/CopyValueButton.tsx:60`)
- ✅ **[1]** A11Y — Timeline pan/zoom/scrub is 100% pointer-only — sliders/handles are not focusable and the declared pan/zoom labels are dead code (`lib/components/input/timeline/Timeline.tsx:964`)
- ✅ **[2]** A11Y — Timeline ARIA is structurally invalid: interactive roles nested inside role="slider" (presentational children), epoch-ms aria-valuenow, nameless icon-only event buttons, dead `description` prop (`lib/components/input/timeline/Timeline.tsx:964`)
- ✅ **[3]** A11Y — ColorCurves: no keyboard way to add a curve point — surface interaction is pointerdown-only (`lib/components/input/colorCurves/ColorCurves.tsx:349`)
- 🔶 **[4]** A11Y — SearchSelectPicker popover trigger is a non-focusable clickable <div> — keyboard users cannot open the picker in the default popover mode (`lib/components/input/searchSelectPicker/SearchSelectPicker.tsx:196`)
- 🔶 **[5]** A11Y — InlineEdit affordance buttons activate on mousedown only and stay invisible when keyboard-focused (`lib/components/input/inlineEdit/InlineEdit.tsx:261`)
- ✅ **[6]** A11Y — StaggeredCheckboxes ships fake tree semantics: role="tree"/"treeitem" without the tree keyboard model, plus duplicated checked/expanded ARIA (`lib/components/input/staggeredCheckboxes/StaggeredCheckboxes.tsx:295`)
- ✅ **[7]** A11Y — LocationPicker value can only be set by clicking the map — no keyboard alternative, no change announcement (`lib/components/input/locationPicker/LocationPicker.tsx:255`)
- ✅ **[8]** I18N — Hardcoded English UI/aria strings across the input components — none route through the library Translation system (lib/lib/languages.ts) (`lib/components/input/locationPicker/LocationPicker.tsx:272`)
- ✅ **[15]** UX — Timeline header row mounts when zooming with no title set — whole track shifts down mid-drag (`lib/components/input/timeline/Timeline.tsx:796`)
- ✅ **[20]** REACT — LocationPicker uncontrolled mode: pin marker never appears/moves on click (componentDidUpdate compares against current state, not prevState) (`lib/components/input/locationPicker/LocationPicker.tsx:104-111`)
- ✅ **[21]** REACT — NumberInput swallows '-' and '.' keystrokes — negative numbers cannot be typed, and '1.5' silently becomes 15 (`lib/components/input/numberInput/NumberInput.tsx:66,103-117`)
- ✅ **[22]** REACT — Timeline startPointerDrag: no pointercancel handling, no pointerId filtering, body-style restore race, and no unmount cleanup; track also lacks touch-action (`lib/components/input/timeline/Timeline.tsx:299-323,874-877`)
- ✅ **[31]** A11Y — KeyComboRecorder creates a keyboard trap while recording — Tab/Enter/Space/Escape are all swallowed, so recording can only be stopped with a mouse (`lib/components/actions/keyComboRecorder/KeyComboRecorder.tsx:79`)
- ✅ **[32]** A11Y — KeyComboDisplay icon-only keycaps have no text alternative — screen readers cannot read shortcuts containing Shift/Enter/Tab/arrows/Cmd (`lib/components/actions/keyComboDisplay/KeyComboDisplay.tsx:181`)
- ✅ **[33]** A11Y — DateTimePicker/DateTimeRangePicker calendar cannot be opened with the keyboard — calendar button only handles onPointerDown (`lib/components/dateTime/dateTimePicker/DateTimeInput.tsx:69`)
- ✅ **[34]** A11Y — TimePicker columns are fake listboxes: 24/60/60 individually tabbable buttons with no roving tabindex, and `disabled` only blocks the pointer, not the keyboard (`lib/components/dateTime/dateTimePicker/TimePicker.tsx:79`)
- ✅ **[35]** I18N — DateTime picker family hardcodes ~15 user-facing English strings outside the Translation contract (`lib/components/dateTime/dateTimeRangePicker/DateTimeRangePicker.tsx:394`)
- ✅ **[36]** I18N — Timeline ships hardcoded English DEFAULT_LABELS and never consumes the translation system (`lib/components/dateTime/timeline/Timeline.tsx:51`)
- ✅ **[37]** A11Y — LogLevelSlider has no accessible name and announces a bare index instead of the level; LoggingConfig labels are not associated with their controls (`lib/components/settings/loggingConfig/LogLevelSlider.tsx:50`)
- ✅ **[43]** UX — SettingsPanel has no responsive layout — fixed 192px nav + 200px label column break far above 320px (`lib/components/settings/settingsPanel/SettingsPanel.tsx:293`)
- ✅ **[45]** UX — DateTimeRangePicker popover (2 months + two TimePickers) exceeds small-screen height with overflow-clip and no max-height (`lib/components/dateTime/dateTimeRangePicker/DateTimeRangePicker.tsx:443`)
- ✅ **[55]** REACT — Controlled-value resync in useDateTimePicker/useDateTimeRangePicker keys on Date reference identity — parent re-renders wipe in-progress input text (`lib/components/dateTime/dateTimePicker/useDateTimePicker.ts:97`)
- ✅ **[64]** A11Y — ConsoleManager tab reorder/move is drag-and-drop only — no keyboard alternative (`lib/components/console/consoleManager/ConsoleManager.tsx:602`)
- ✅ **[65]** A11Y — Waveform claims role="slider" but is not focusable or keyboard operable (`lib/components/files/audioPlayer/Waveform.tsx:187`)
- ✅ **[66]** A11Y — Terminal never enables or exposes xterm.js screenReaderMode — terminal output is invisible to screen readers (`lib/components/console/terminal/XtermTerminal.tsx:75`)
- ✅ **[77]** I18N — AudioPlayer, Lyrics, LogView and FileIcon bypass the Translation system — English defaults ship to all locales (`lib/components/files/audioPlayer/types.ts:19`)
- ✅ **[88]** REACT — Unvalidated localStorage hydration can throw in the constructor, causing a persistent crash-loop on every mount (`lib/components/console/consoleManager/ConsoleManager.tsx:385`)
- ✅ **[89]** REACT — MachineMonitor websocket remount key is the constant 'ws-instance' — swapping WebSocket instances is silently a no-op (`lib/components/console/machineMonitor/MachineMonitor.tsx:105`)
- ✅ **[90]** REACT — AudioPlayer media listeners are attached mount-only; a runtime `variant` change remounts the <audio> element and permanently detaches all status updates (`lib/components/files/audioPlayer/AudioPlayer.tsx:295`)
- ✅ **[91]** PERF — LogView renders and re-filters the entire lines array unvirtualized on every update, with index keys (`lib/components/console/logView/LogView.tsx:82`)
- ✅ **[98]** A11Y — PrimaryMenu fixed variant removes the focus outline with no replacement and has a 28px trigger (`lib/components/appShell/primaryMenu/PrimaryMenu.tsx:149`)
- ✅ **[101]** A11Y — Map: stopping geolocation tracking is only reachable via right-click on the tracking button (`lib/components/map/Map.tsx:462`)
- ✅ **[102]** A11Y — NodeEditor: connections can only be created by mouse drag — no keyboard alternative or documented exemption (`lib/components/editor/nodeEditor/TypedHandle.tsx:36`)
- ✅ **[109]** A11Y — ExpandableSection aria-label override hides the visible header from the trigger's accessible name (`lib/components/navigation/expandableSection/ExpandableSection.tsx:152`)
- ✅ **[112]** UX — NodeEditor colorMode="system" ignores the MOWS theme (class-driven .theme-dark) (`lib/components/editor/nodeEditor/NodeEditorImpl.tsx:210`)
- ✅ **[123]** REACT — GlobalContextMenu unregistered-child fallback crashes the render instead of showing the entry (`lib/components/appShell/globalContextMenu/GlobalContextMenu.tsx:87`)
- ✅ **[124]** REACT — ShareDialog reset effect wipes in-progress user input on any parent re-render while the dialog is open (`lib/components/identity/shareDialog/ShareDialog.tsx:251`)
- ✅ **[134]** A11Y — Calendar year-picker overlay has no focus management (focus is dropped to <body>, no trap, no restore) (`lib/components/ui/calendar.tsx:119`)
- ✅ **[135]** A11Y — Slider thumb loses its accessible name when only `aria-label` is passed — the role="slider" element is unnamed (`lib/components/ui/slider.tsx:82`)
- ✅ **[138]** FW — Dead Tailwind v4 classes: v3 `[--var]` shorthand no longer compiles — Select loses its viewport max-height (`lib/components/ui/select.tsx:76`)
- ✅ **[144]** A11Y — Sidebar resize handle: pointer-only, 4px hit target, no keyboard path despite separator ARIA (`lib/components/ui/sidebar.tsx:400`)
- ✅ **[146]** A11Y — Steps `selection` mode's documented onClick pattern yields non-focusable, mouse-only steps (`lib/components/ui/steps.tsx:420`)
- ✅ **[147]** UX — Badge status variants (success/warning/info) fail text contrast in light mode (`lib/components/ui/badge.tsx:21`)
- ✅ **[148]** UX — Disabled Slider is visually indistinguishable and can still be reset by double-click (`lib/components/ui/slider.tsx:83`)
- ✅ **[154]** REACT — Calendar passes inline-defined components (Root, Chevron, CaptionLabel, WeekNumber) to DayPicker — whole subtree remounts on every Calendar re-render; this is the node-replacement race the pointerdown hack papers over (`lib/components/ui/calendar.tsx:211`)
- ✅ **[155]** REACT — Sidebar resize drag: window listeners have no unmount/pointercancel cleanup and can leave document.body.userSelect='none' stuck (`lib/components/ui/sidebar.tsx:337`)
- ✅ **[163]** I18N — 10+ components ship English-only DEFAULT_*_STRINGS and never bridge to the MowsContext translation system — German apps render English UI (`lib/components/input/imageEditor/strings.ts:1`)
- ✅ **[164]** I18N — Calendar never receives a locale — month captions and weekday headers are always English (react-day-picker default), even in German apps (`lib/components/ui/calendar.tsx:128`)
- ✅ **[165]** I18N — setLanguage never updates document.documentElement.lang (or dir) — screen readers keep the boot-time pronunciation after a language switch (`lib/lib/mowsContext/MowsContext.tsx:617`)
- ✅ **[166]** I18N — pickLanguage crashes when the app-supplied languages list lacks en-US, and region-tagged codes never match browser variants (`lib/lib/mowsContext/MowsContext.tsx:313`)
- ✅ **[177]** RULES — ResourceList column-header sort trigger is a clickable <span> with no keyboard access or focus indicator (`lib/components/list/ResourceList/rowHandlers/Column.tsx:173`)
- ✅ **[190]** API — Two competing i18n mechanisms: `strings` props with English defaults vs MowsContext translations (`lib/components/identity/shareDialog/ShareDialog.tsx:50`)
- ✅ **[202]** FW — HotkeyManager attaches a global document keydown listener that is never removed — leaks and double-dispatches (`lib/lib/mowsContext/HotkeyManager.tsx:79`)
- ✅ **[206]** FW — Documented quota-exceeded recovery (evict 50%, disable, toast) is dead code — SettingsManager swallows the error first (`lib/lib/mowsContext/ActionManager.tsx:702`)
- ✅ **[207]** FW — Recent-actions MRU is write-only: loadRecentActions() exists but is never called anywhere (`lib/lib/mowsContext/ActionManager.tsx:1150`)
- ✅ **[208]** API — MowsContextType.auth is typed non-optional but is undefined when no auth is configured — the doc comment claims a stub exists (`lib/lib/mowsContext/MowsContext.tsx:659`)
- ✅ **[216]** DEP — npm-Paket ist 113,6MB unpacked / 23,5MB Tarball: 84MB Sourcemaps + 2,6MB stats.html werden mitpubliziert (`package.json:30-32`)
- ✅ **[217]** DEP — Publish-Pipeline hat kein Typecheck-Gate: prepublishOnly und CI führen `pnpm typecheck` nicht aus, und der dts-Emit ist auf noEmitOnError:false gestellt (`package.json:67`)
- ✅ **[227]** DOC — DocPage two-column shell never stacks below lg — PageIndex rail crushes content on 320-1023px viewports (`src/examples/harness/docPage/DocPage.tsx:23`)
- ✅ **[228]** DOC — Docs site has no mobile sidebar pattern — permanently-visible resizable panel instead of a drawer (`src/App.tsx:431`)
- ✅ **[237]** REACT — Singleton edit-engine worker: a second ImageEditor instance silently corrupts the first one's preview and export (`lib/components/input/imageEditor/editEngineClient.ts:47`)
- ✅ **[238]** A11Y — Global document Space/Enter keydown handlers preventDefault and break keyboard activation for every button on the page (`lib/components/input/imageEditor/ImageEditor.tsx:1963`)
- ✅ **[239]** PERF — 'Visualize spots' runs a multi-pass full-frame filter on the MAIN thread for every rendered preview frame (`lib/components/input/imageEditor/ImageEditor.tsx:716`)
- ✅ **[242]** REACT — readNum treats a missing localStorage key as 0 — brush/spot feather defaults are silently 0 on first use (`lib/components/input/imageEditor/ImageEditor.tsx:150`)
- ✅ **[244]** PERF — Worker and its full-resolution pixel cache are never released — ~170 MB retained after the editor unmounts (`lib/components/input/imageEditor/editEngineClient.ts:296`)
- ✅ **[247]** UX — Spot/heal tool conflicts with left-drag pan when zoomed in — pan steals pointer capture mid-placement (`lib/components/input/imageEditor/ImageEditor.tsx:1944`)
- ✅ **[248]** UX — Moving the Rotation slider silently replaces or wipes the user's crop (`lib/components/input/imageEditor/ImageEditor.tsx:874`)
- ✅ **[249]** A11Y — Canvas editing (censor, crop, spot) is pointer-only: interactive overlay divs with no role, tabIndex, or keyboard path (`lib/components/input/imageEditor/ImageEditor.tsx:2282`)
- ✅ **[250]** UX — No touch path for core interactions: zoom is wheel-only, brush resize is Alt/right-drag-only, pan needs middle button or Space (`lib/components/input/imageEditor/ImageEditor.tsx:1917`)
- ✅ **[260]** REACT — AudioContext / volume-boost graph is never closed on unmount despite comment claiming it is (`lib/components/files/fileViewer/formats/videoViewer/VideoViewer.tsx:225`)
- ✅ **[261]** FW — Hardcoded crossOrigin="anonymous" on the main <video> breaks playback of CORS-less cross-origin sources (`lib/components/files/fileViewer/formats/videoViewer/VideoViewer.tsx:770`)
- ✅ **[262]** A11Y — Wrapper-level onKeyDown has no target guard — hijacks keys from focused control-bar widgets (`lib/components/files/fileViewer/formats/videoViewer/VideoViewer.tsx:700`)
- ✅ **[263]** A11Y — Auto-hidden control bar stays keyboard-focusable while invisible and keyboard input never re-reveals it (`lib/components/files/fileViewer/formats/videoViewer/ControlBar.tsx:396`)
- ✅ **[275]** A11Y — No list/option ARIA semantics; rows, grid cells, sort headers and checkbox cell are clickable div/span without role or tabIndex (`lib/components/list/ResourceList/rowHandlers/Column.tsx:497`)
- ✅ **[276]** UX — Cmd (metaKey) not supported although the docs promise Ctrl/Cmd behavior — multi-select broken on macOS (`lib/components/list/ResourceList/ResourceList.tsx:315`)
- ✅ **[277]** UX — ArrowDown navigation wraps to the top at the loaded-cache boundary instead of the end of the list (`lib/components/list/ResourceList/rowHandlers/Column.tsx:307`)
- ✅ **[278]** PERF — deselectAll and selectAll fetch the ENTIRE dataset (limit = totalItemCount) (`lib/components/list/ResourceList/ResourceList.tsx:751`)
- ✅ **[279]** API — Dead API surface: onSearch/onRefresh/onListTypeChange never fire and commitSearch never sends the search term (`lib/components/list/ResourceList/ResourceListTypes.tsx:133`)
- ✅ **[280]** RULES — No loading skeleton and no empty state — unloaded rows and empty lists render blank (`lib/components/list/ResourceList/rowHandlers/Column.tsx:347`)
- ✅ **[288]** UX — No scroll-position preservation when older messages are prepended — viewport jumps and pagination chain-loads the whole history (`lib/components/chat/Chat/Chat.tsx:268`)
- ✅ **[289]** A11Y — Message list has no list/log semantics and no live region — `role="listitem"` rows are ARIA-orphaned and new messages are silent for screen readers (`lib/components/chat/Chat/Chat.tsx:481`)
- ✅ **[290]** A11Y — MediaLightbox is a hand-rolled modal without focus trap, focus management, or the ui/ Dialog primitive (`lib/components/chat/Chat/media.tsx:62`)
- ✅ **[291]** I18N — Chat is not wired into the library Translation system — German (or any non-English) apps get English chat UI by default (`lib/components/chat/Chat/types.ts:219`)
- ✅ **[292]** REACT — Voice recording is not stopped on Composer unmount — microphone stream stays live (`lib/components/chat/Chat/Composer.tsx:152`)
- ✅ **[293]** UX — Inline edit textarea submits on Enter during IME composition — Composer guards this, the edit path does not (`lib/components/chat/Chat/MessageRow.tsx:195`)
- ✅ **[294]** A11Y — Clickable message-row div has no keyboard path (no tabIndex, no key handler, no interactive role) (`lib/components/chat/Chat/MessageRow.tsx:549`)
- ✅ **[301]** A11Y — Emoji grid has no keyboard navigation: 1914 raw tab stops and broken role="grid" semantics (`lib/components/input/emojiPicker/EmojiPicker.tsx:219`)
- ✅ **[305]** I18N — Chat's embedded EmojiPicker cannot be localized — Composer passes no strings and ChatStrings has no passthrough (`lib/components/chat/Chat/Composer.tsx:406`)
- ✅ **[306]** I18N — Emoji names and search corpus are English-only although emojibase-data ships localized datasets (`lib/components/input/emojiPicker/generateEmojiData.mjs:28`)
- ✅ **[316]** FW — All time-grid geometry and drag/nudge/slot math uses fixed-millisecond arithmetic — wrong positions and wrong created/moved times on DST-transition days (`lib/components/dateTime/scheduler/TimeGridView.tsx:34`)
- ✅ **[317]** A11Y — Empty-slot creation is keyboard-broken: keyboard activation always yields the window-start time and there is no way to pick a slot by keyboard (`lib/components/dateTime/scheduler/TimeGridView.tsx:120`)
- ✅ **[318]** UX — startDrag has no pointer-button/isPrimary guard — right-/middle-click and secondary touches start drags and can commit unintended reschedules (`lib/components/dateTime/scheduler/TimeGridView.tsx:207`)
- ✅ **[319]** REACT — Drag session never handles pointercancel — an interrupted touch drag sticks, and the next tap commits the stale move (`lib/components/dateTime/scheduler/TimeGridView.tsx:269`)
- ✅ **[320]** UX — Month view has no scroll and enforces min-h-24 cells — rows overlap/clip at the component's own minimum height and in the documented 36rem examples (`lib/components/dateTime/scheduler/MonthView.tsx:100`)

## minor (193)

- ✅ **[9]** A11Y — ColorCurves keyboard focus indicator on curve points is a no-op: Tailwind ring (box-shadow) does not render on SVG <circle>, and outline is removed (`lib/components/input/colorCurves/ColorCurves.tsx:710`)
- ✅ **[10]** A11Y — ColorCurves channel switcher: role="tablist"/"tab" without the tabs keyboard pattern, built from raw <button> elements (`lib/components/input/colorCurves/ColorCurves.tsx:492`)
- ✅ **[11]** A11Y — ButtonSelect icon-only buttons rely on optional title for their accessible name; generic hardcoded group label (`lib/components/input/buttonSelect/ButtonSelect.tsx:61`)
- ✅ **[12]** A11Y — Touch targets far below 44px across the input group with no documented exemption (`lib/components/input/timeline/Timeline.tsx:959`)
- ✅ **[13]** A11Y — NumberInput steppers are pointer-only with no keyboard parity on the input (no ArrowUp/ArrowDown stepping) (`lib/components/input/numberInput/NumberInput.tsx:127`)
- ✅ **[14]** UX — ButtonSelect selected state is visually identical to the hover state of unselected options (`lib/components/input/buttonSelect/ButtonSelect.tsx:59`)
- ✅ **[16]** RULES — SliderField renders a raw <input type="text"> instead of the ui/ Input primitive; edit swap changes the field's width (`lib/components/input/sliderField/SliderField.tsx:129`)
- ✅ **[17]** RULES — Timeline uses raw <button> elements for reset-zoom and event markers instead of ui/ primitives (`lib/components/input/timeline/Timeline.tsx:809`)
- ✅ **[18]** UX — Timeline playhead grip is clipped by the track's overflow-hidden (`lib/components/input/timeline/Timeline.tsx:937`)
- ✅ **[19]** UX — OptionPicker: hardcoded `Options` default trigger label and no empty state for zero options (`lib/components/input/optionPicker/OptionPicker.tsx:57`)
- ✅ **[23]** REACT — LocationPicker.syncMarker: await loadMapbox() race creates duplicate/orphaned markers and can add a marker after unmount (`lib/components/input/locationPicker/LocationPicker.tsx:202-230,128-134`)
- ✅ **[24]** REACT — ColorCurves: index-as-key on insertable/deletable curve points plus index-based activePointIndex that goes stale across channel switches (`lib/components/input/colorCurves/ColorCurves.tsx:664,232-234,219-228`)
- ✅ **[25]** REACT — SliderField scrub: no onPointerCancel/onLostPointerCapture — stale scrub ref makes plain hovering change the value (`lib/components/input/sliderField/SliderField.tsx:86-105`)
- ✅ **[26]** REACT — InlineEdit async onCommit: floating promise (unhandled rejection) and visual revert to the old value while the commit is in flight (`lib/components/input/inlineEdit/InlineEdit.tsx:120-131,86-99,206-208`)
- ✅ **[27]** PERF — StaggeredCheckboxes: getNodeState re-walks the full subtree for every rendered node on every render (`lib/components/input/staggeredCheckboxes/StaggeredCheckboxes.tsx:99-112,287`)
- ✅ **[28]** PERF — SearchSelectPicker: cmdk filter does items.find per item — O(n²) string scans per keystroke (`lib/components/input/searchSelectPicker/SearchSelectPicker.tsx:119-123`)
- ✅ **[38]** A11Y — KeyboardShortcutEditor recording dialog: validation error is not announced (no live region) and the sr-only input's aria-label is the untranslated literal 'hotkey-input' (`lib/components/actions/keyboardShortcutEditor/KeyboardShortcutEditor.tsx:510`)
- ✅ **[39]** A11Y — KeyboardShortcutEditor icon-only Edit/Reset/Delete buttons rely on title alone, and the recording field is a clickable div without role (`lib/components/actions/keyboardShortcutEditor/KeyboardShortcutEditor.tsx:387`)
- ✅ **[40]** RULES — ActionDisplay uses the ASCII pipe '|' as a visual separator and exposes disabledReason only via title (`lib/components/actions/actionDisplay/ActionDisplay.tsx:79`)
- ✅ **[41]** I18N — LanguagePicker/ThemePicker leak untranslated strings and an unhidden flag emoji into picker rows (`lib/components/settings/languagePicker/LanguagePicker.tsx:48`)
- ✅ **[42]** A11Y — Programmatic smooth scrolling ignores prefers-reduced-motion (`lib/components/dateTime/dateTimePicker/TimePicker.tsx:63`)
- ✅ **[44]** UX — Date/time text input: invalid or out-of-order input is silently reverted with no error feedback (`lib/components/dateTime/dateTimePicker/useDateTimePicker.ts:122`)
- ✅ **[47]** A11Y — Hotkey recording field has no visible focus indicator and a non-translated technical aria-label (`lib/components/actions/keyboardShortcutEditor/KeyboardShortcutEditor.tsx:484`)
- ✅ **[48]** UX — Timeline playhead grip's 'wider hit zone' is dead code — pointer-events-none makes the effective grip ~12px (`lib/components/dateTime/timeline/Timeline.tsx:915`)
- 🔶 **[49]** API — TimelineEvent.description is documented as the tooltip content but is never rendered (`lib/components/dateTime/timeline/Timeline.tsx:33`)
- ✅ **[50]** UX — LoggingConfig add-filter row uses fixed widths in a non-wrapping flex row — overflows at narrow widths (`lib/components/settings/loggingConfig/LoggingConfig.tsx:138`)
- ✅ **[51]** UX — SettingsPanel Suspense fallbacks are blank fixed-height divs instead of skeletons (`lib/components/settings/settingsPanel/SettingsPanel.tsx:350`)
- ✅ **[52]** REACT — SettingsPanel scroll-spy permanently breaks after toggling to JSON view and back (IntersectionObserver bound to stale DOM) (`lib/components/settings/settingsPanel/SettingsPanel.tsx:224`)
- ✅ **[53]** REACT — KeyboardShortcutEditor renders an unsubscribed mutable store and papers over it with forceUpdate() x4 — stale after external hotkey changes (`lib/components/actions/keyboardShortcutEditor/KeyboardShortcutEditor.tsx:130`)
- 🔶 **[54]** REACT — LoggingConfig duplicates global mutable Logger statics into component state and persists via raw localStorage, bypassing SettingsManager (`lib/components/settings/loggingConfig/LoggingConfig.tsx:47`)
- ✅ **[56]** REACT — Hotkey-record dialog focus-forwarding uses e.target instead of e.currentTarget — clicking the combo/placeholder does not refocus the input (`lib/components/actions/keyboardShortcutEditor/KeyboardShortcutEditor.tsx:485`)
- ✅ **[57]** PERF — DateTimeDisplay constructs a new Intl.DateTimeFormat on every render — hot path in lists (`lib/components/dateTime/dateTimeDisplay/DateTimeDisplay.tsx:28`)
- ✅ **[58]** PERF — log.debug in KeyboardShortcutEditor's render path captures a stack trace on every keystroke even when DEBUG is filtered out (`lib/components/actions/keyboardShortcutEditor/KeyboardShortcutEditor.tsx:286`)
- ✅ **[59]** REACT — ThemePicker reads window.matchMedia during render without subscribing — stale "(dark)/(light)" system hint (`lib/components/settings/themePicker/ThemePicker.tsx:33`)
- ✅ **[67]** A11Y — Lyrics: every clickable line is a tabIndex=0 tab stop — a long song injects hundreds of tab stops (`lib/components/files/lyrics/Lyrics.tsx:230`)
- ✅ **[68]** A11Y — Sub-44px interactive targets throughout console/files surfaces without documented exemption (`lib/components/console/consoleManager/ConsoleManager.tsx:924`)
- ✅ **[69]** A11Y — ConsoleManager ARIA tabs wiring incomplete: no tabpanel roles, no aria-controls, unlabeled rename input (`lib/components/console/consoleManager/ConsoleManager.tsx:1040`)
- ✅ **[70]** A11Y — LogView has no log semantics or live region and an icon-only clear button without aria-label (`lib/components/console/logView/LogView.tsx:104`)
- ✅ **[71]** A11Y — Lyrics auto-scroll animates on every line advance without respecting prefers-reduced-motion (`lib/components/files/lyrics/Lyrics.tsx:95`)
- ✅ **[72]** UX — AudioPlayer hides BOTH mute and volume below the sm breakpoint — code contradicts its own comment (`lib/components/files/audioPlayer/AudioPlayer.tsx:559`)
- ✅ **[73]** A11Y — MachineMonitor/VncMonitor remote screen has no accessible name, role, or connection-state announcement (`lib/components/console/machineMonitor/VncMonitor.tsx:54`)
- ✅ **[74]** A11Y — FileIcon img alt is hardcoded English and redundant next to visible filenames (`lib/components/files/fileIcon/FileIcon.tsx:53`)
- ✅ **[75]** A11Y — ResourceList keyboard container uses focus:outline-none with no replacement focus indicator (`lib/components/list/ResourceList/ResourceList.tsx:966`)
- ✅ **[78]** I18N — ConsoleManager hardcodes toolbar labels and empty states despite already consuming context.t.consoleManager (`lib/components/console/consoleManager/ConsoleManager.tsx:991`)
- 🔶 **[79]** UX — ConsoleManager row hover reveals action buttons via hidden→flex, shifting the tab label (rule 3) (`lib/components/console/consoleManager/ConsoleManager.tsx:912`)
- ✅ **[80]** UX — MachineMonitor loading fallback is a blank box by default and there is no disconnected/error state (`lib/components/console/machineMonitor/MachineMonitor.tsx:63`)
- ✅ **[81]** UX — LogView icon-only clear button uses text-button size `sm` instead of an icon size, title-attr instead of Tooltip (`lib/components/console/logView/LogView.tsx:104`)
- ✅ **[82]** UX — Lyrics lines have no overflow handling for long unbreakable words (`lib/components/files/lyrics/Lyrics.tsx:209`)
- ✅ **[83]** UX — PlaybackRateControl popover defaults to fixed 22rem width — wider than the 320px minimum viewport (`lib/components/files/playbackRateControl/PlaybackRateControl.tsx:113`)
- ✅ **[87]** REACT — ConsoleType.render is documented 'called once per terminal' but is invoked on every ConsoleManager render pass (`lib/components/console/consoleManager/ConsoleManager.tsx:766`)
- ✅ **[92]** PERF — Waveform/slider scrubbing writes el.currentTime on every pointermove, contradicting the component's own commit-on-release design note (`lib/components/files/audioPlayer/AudioPlayer.tsx:397`)
- ✅ **[93]** REACT — AudioPlayer keeps stale duration/currentTime/error when the `src` prop changes (`lib/components/files/audioPlayer/AudioPlayer.tsx:218`)
- ✅ **[94]** REACT — XtermTerminal mutates document.body during render via resolveCssVar in a useState initializer (`lib/components/console/terminal/XtermTerminal.tsx:52`)
- ✅ **[100]** A11Y — GlobalContextMenu: focus is not restored on close — Radix trigger is a transient zero-size aria-hidden span (`lib/components/appShell/globalContextMenu/GlobalContextMenu.tsx:227`)
- ✅ **[103]** A11Y — HistoryPanel clear button: fixed aria-label contradicts the visible two-stage confirmation label (`lib/components/appShell/historyPanel/HistoryPanel.tsx:210`)
- ✅ **[104]** A11Y — Weather metrics rely on aria-hidden icons (and title tooltips) alone to convey meaning (`lib/components/map/weatherChip/WeatherChip.tsx:226`)
- ✅ **[105]** RULES — WeatherExpandable defaults to Unicode emoji glyphs — violates the lucide-only icon rule (`lib/components/map/weatherExpandable/WeatherExpandable.tsx:137`)
- ✅ **[106]** I18N — ErrorBoundary default fallback and toast are hardcoded English, bypassing the Translation system (`lib/components/utils/errorBoundary/ErrorBoundary.tsx:65`)
- ✅ **[107]** A11Y — ModalHandler/ImperativeModalSlot misuse aria-describedby={undefined} on empty DialogDescription elements (`lib/components/appShell/modalHandler/ModalHandler.tsx:41`)
- ✅ **[108]** A11Y — Imperative alert() replacement conveys severity only via an aria-hidden colored icon (`lib/components/appShell/modalHandler/ImperativeModalSlot.tsx:25`)
- ✅ **[110]** A11Y — scrollToSection always smooth-scrolls — prefers-reduced-motion is ignored by PageIndex and SectionHeading (`lib/components/navigation/pageIndex/PageIndex.tsx:186`)
- ✅ **[111]** A11Y — CodeSnippet block mode renders a scrollable <pre> that keyboard users cannot scroll (`lib/components/code/codeSnippet/MonacoColorizer.tsx:210`)
- ✅ **[113]** UX — CodeViewer fitContent silently clips long lines — no wrap, no scrollbar, no affordance (`lib/components/code/codeViewer/MonacoCodeEditor.tsx:202`)
- ✅ **[114]** UX — HistoryPanel toolbar overflows below ~480px (fixed w-48 select, non-wrapping row) (`lib/components/appShell/historyPanel/HistoryPanel.tsx:180`)
- ✅ **[115]** UX — HistoryPanel two-stage clear: armed label resizes the toolbar and never auto-resets (contrary to its own comment) (`lib/components/appShell/historyPanel/HistoryPanel.tsx:216`)
- ✅ **[116]** UX — ShareDialog has no internal scroll — long action lists overflow the dialog (`lib/components/identity/shareDialog/ShareDialog.tsx:375`)
- ✅ **[117]** UX — Avatar hover style is dead code and its ring is a currentColor outline instead of the border token (`lib/components/identity/avatar/Avatar.tsx:26`)
- ✅ **[118]** A11Y — Map overlay controls are 32px, below the touch-target floor on a touch-first surface (`lib/components/map/Map.tsx:552`)
- ✅ **[119]** RULES — No prefers-reduced-motion handling anywhere in the library (skeleton pulses, dialog/menu zoom-slide animations) (`lib/components/code/codeViewer/CodeViewer.tsx:70`)
- ✅ **[120]** RULES — SectionHeading renders a literal ASCII "#" as its anchor icon (`lib/components/navigation/sectionHeading/SectionHeading.tsx:78`)
- ✅ **[122]** UX — PrimaryMenu loading prop renders null instead of a skeleton — sidebar footer pops in (`lib/components/appShell/primaryMenu/PrimaryMenu.tsx:121`)
- ✅ **[125]** REACT — MonacoColorizer memoizes setTheme per id forever — switching code theme back leaves snippets rendered in the wrong theme's colors (`lib/components/code/codeSnippet/MonacoColorizer.tsx:41`)
- ✅ **[127]** PERF — CommandPalette builds the full command catalog (getState on every action, per-category localeCompare sorts) on every render even while closed (`lib/components/appShell/commandPalette/CommandPalette.tsx:124`)
- ✅ **[128]** REACT — Map: `projection`, `interactive` and `hash` prop changes after mount are silently ignored; unmount path calls setState (`lib/components/map/Map.tsx:235`)
- ✅ **[129]** REACT — Shiki init failure leaves CodeViewer permanently blank: no .catch on the ready promise, and rejected promises are cached forever (`lib/components/code/codeViewer/MonacoCodeEditor.tsx:123`)
- ✅ **[130]** REACT — PageIndex scrollspy resolves its scroll container once per ids-change; content that becomes scrollable later pins the listener to window (`lib/components/navigation/pageIndex/PageIndex.tsx:122`)
- ✅ **[131]** REACT — HistoryPanel undoToHere is a fire-and-forget async loop with no concurrency guard or disabled state (`lib/components/appShell/historyPanel/HistoryPanel.tsx:118`)
- ✅ **[136]** A11Y — DataTable clickable rows are mouse-only — no tabIndex, role, or keyboard handler (`lib/components/ui/data-table.tsx:106-119`)
- ✅ **[137]** I18N — Hardcoded English built-in strings across ui/ primitives bypass the Translation system (`lib/components/ui/dialog.tsx:65`)
- ✅ **[139]** A11Y — Step loading state is invisible to screen readers — aria-hidden SVG carries the progressbar role (`lib/components/ui/steps.tsx:193-199`)
- ✅ **[140]** A11Y — Slider double-click reset (resetValue) has no keyboard equivalent (`lib/components/ui/slider.tsx:45-51`)
- ✅ **[141]** A11Y — Touch targets well below 44px on locally-added variants with no documented exemption (`lib/components/ui/button.tsx:29`)
- ✅ **[142]** A11Y — Global Ctrl/Cmd+B sidebar shortcut fires while typing and bypasses the library's own hotkey manager (`lib/components/ui/sidebar.tsx:171-184`)
- ✅ **[143]** A11Y — CommandInput has no accessible label mechanism — naming relies on placeholder only (`lib/components/ui/command.tsx:42-57`)
- ✅ **[145]** UX — Sidebar content lags 200ms behind the resize drag — gap element animates `width` unconditionally (`lib/components/ui/sidebar.tsx:369`)
- 🔶 **[149]** UX — Slider interactive area is 16px tall with a 16px thumb — no touch-target mitigation (`lib/components/ui/slider.tsx:83`)
- ✅ **[150]** A11Y — Invalid ARIA: aria-orientation on the Steps <ol> (and documented as a feature) (`lib/components/ui/steps.tsx:126`)
- ✅ **[151]** UX — Horizontal Step titles/descriptions have no overflow handling (`lib/components/ui/steps.tsx:321`)
- ✅ **[152]** UX — DialogContent drift: no mobile margin (edge-to-edge under 640px) and max-h without scroll handling (`lib/components/ui/dialog.tsx:53`)
- ✅ **[156]** PERF — Sidebar resize is a re-render hot path: every pointermove writes document.cookie and pushes a new context value to every sidebar consumer (`lib/components/ui/sidebar.tsx:130`)
- ✅ **[157]** REACT — sidebar_state cookie is write-only — collapsed/expanded state silently never persists across reloads (`lib/components/ui/sidebar.tsx:158`)
- ✅ **[158]** RULES — Sidebar cookies use fixed global names, bypassing the storagePrefix/SettingsManager namespacing convention (`lib/components/ui/sidebar.tsx:26`)
- ✅ **[159]** REACT — Calendar freezes 'today' at mount — disableFuture boundary and year picker go stale across midnight (`lib/components/ui/calendar.tsx:34`)
- ✅ **[167]** I18N — Scattered hardcoded English aria-labels/titles across ConsoleManager, ButtonSelect, LocationPicker, Chat MessageRow and ui/ primitives (`lib/components/console/consoleManager/ConsoleManager.tsx:991`)
- ✅ **[168]** I18N — Chat timestamps hardcode 24h HH:MM and DateDivider falls through to the browser locale, mixing locales with ChatStrings (`lib/components/chat/Chat/MessageRow.tsx:85`)
- ✅ **[169]** I18N — HistoryPanel formats timestamps with the browser locale instead of the app language (`lib/components/appShell/historyPanel/HistoryPanel.tsx:264`)
- ✅ **[170]** I18N — localesAreCompliant only checks structure — the `actions` index signature, empty strings, and placeholder-token drift all escape it (`lib/lib/languages/localesAreCompliant.test.ts:22`)
- ✅ **[171]** I18N — German locale mixes formal Sie and informal du, and undoDropped loses its meaning in translation (`lib/lib/languages/de/default.ts:143`)
- ✅ **[172]** I18N — ResourceList cross-list overlay renders the subject-less fragment "does not accept drops" (`lib/components/list/ResourceList/ResourceList.tsx:859`)
- ✅ **[173]** I18N — RTL: Chat message layout and PageIndex rail use physical directional utilities that do not mirror under dir="rtl" (`lib/components/chat/Chat/MessageRow.tsx:624`)
- ✅ **[174]** I18N — Stale duplicate Timeline in dateTime/timeline lacks the RTL dir="ltr" fix that the exported input/timeline copy has (`lib/components/dateTime/timeline/Timeline.tsx:779`)
- ✅ **[176]** I18N — WeatherExpandable ships hardcoded German default strings that bypass the Translation system entirely (`lib/components/map/weatherExpandable/types.ts:138`)
- ✅ **[178]** RULES — ResourceList selection checkbox: non-interactive <div onClick> wrapper that mutates the React synthetic event (e.ctrlKey = true) (`lib/components/list/ResourceList/rowHandlers/Column.tsx:478`)
- 🔶 **[179]** RULES — ResourceList grid items are click-only <div>s — not focusable, no keyboard activation (`lib/components/list/ResourceList/rowHandlers/Grid.tsx:114`)
- ✅ **[180]** FW — Dead duplicate Timeline component left behind after taxonomy move — stale pre-fix copy with its own live test suite (`lib/components/dateTime/timeline/Timeline.tsx:1`)
- ✅ **[181]** RULES — ButtonSelect docs teach Unicode box-drawing glyphs as icons (▦ ≣ ▤) in live examples and snippets (`src/examples/buttonSelect/Default.tsx:15`)
- ✅ **[182]** RULES — Live alert() executed by the docs-site example action (`src/exampleActions.ts:177`)
- ✅ **[183]** RULES — BehaviourList harness renders a raw <button> with a hardcoded-English aria-label (`src/examples/harness/docPage/BehaviourList.tsx:118`)
- ✅ **[184]** RULES — Fully static inline styles that belong in Tailwind classes (4 locations) (`lib/components/appShell/globalContextMenu/GlobalContextMenu.tsx:231`)
- ✅ **[185]** RULES — Hardcoded 17px scrollbar-width magic number in ResourceList headers (already solved properly elsewhere in the codebase) (`lib/components/list/ResourceList/rowHandlers/Grid.tsx:69`)
- ✅ **[186]** DOC — CLAUDE.md component taxonomy is missing the map/, chat/, display/ and utils/ groups (`CLAUDE.md:51`)
- ✅ **[187]** API — LanguagePicker declares a `value` prop and silently ignores it (`lib/components/settings/languagePicker/LanguagePicker.tsx:8`)
- 🔶 **[188]** API — Ten different event-prop names for the single concept "the value changed" (`lib/main.ts:1`)
- ✅ **[189]** API — 19 exported components have Props interfaces that are not exported at all (`lib/components/list/ResourceList/ResourceList.tsx:32`)
- ✅ **[191]** API — Controlled/uncontrolled support is inconsistent; SearchSelectPicker has onOpenChange but no `open` prop (`lib/components/input/searchSelectPicker/SearchSelectPicker.tsx:44`)
- ✅ **[192]** API — Library exports a component named `Map`, shadowing the ES built-in (`lib/main.ts:395`)
- ✅ **[193]** API — ImageEditor low-level canvas internals flood the public API surface (`lib/main.ts:296`)
- ✅ **[194]** API — `autofocus` (lowercase f) breaks the library's own `autoFocus` casing (`lib/components/settings/languagePicker/LanguagePicker.tsx:12`)
- 🔶 **[195]** API — Same concept, different prop names: selectedId/selected/value, readOnly/disabled, title/name (`lib/components/input/buttonSelect/ButtonSelect.tsx:16`)
- ✅ **[196]** API — SearchSelectPicker demands three required UI strings from every caller despite a built-in translation system (`lib/components/input/searchSelectPicker/SearchSelectPicker.tsx:38`)
- ✅ **[197]** API — No data-testid support; class components swallow all unknown props, blocking test hooks and aria overrides (`lib/components/input/buttonSelect/ButtonSelect.tsx:12`)
- ✅ **[198]** API — ShareDialog is the only major surface component without className/style; ImageEditor lacks style (`lib/components/identity/shareDialog/ShareDialog.tsx:50`)
- ✅ **[199]** API — Pickers fire onValueChange with `undefined` as a popover-close signal (`lib/components/settings/themePicker/ThemePicker.tsx:64`)
- ✅ **[200]** API — ResourceList `initialRowHandler` is a required stringly-typed prop that throws at runtime on mismatch (`lib/components/list/ResourceList/ResourceList.tsx:51`)
- ✅ **[201]** FW — Imperative confirm/alert/prompt subsystem is never mounted — requestConfirm() promises hang forever (`lib/components/appShell/modalHandler/imperativeRequests.ts:6`)
- ✅ **[203]** FW — The `*` settings subscriber fires on EVERY write, so each action dispatch triggers a full context resync + app-wide re-render (`lib/lib/mowsContext/SettingsManager.ts:347`)
- ✅ **[204]** FW — Monolithic MowsContext value is rebuilt as a fresh object literal on every render — no memoization, no slicing (`lib/lib/mowsContext/MowsContext.tsx:658`)
- 🔶 **[205]** FW — Audit log persisted inside the single settings blob: whole-blob rewrite per action dispatch, cross-tab re-render storm, last-writer-wins races (`lib/lib/mowsContext/ActionManager.tsx:700`)
- ✅ **[209]** UX — 'system' theme never reacts to OS light/dark changes at runtime (`lib/lib/mowsContext/MowsContext.tsx:565`)
- ✅ **[210]** FW — Merged default hotkeys are persisted as user config on every startup — future default changes never reach existing users (`lib/lib/mowsContext/HotkeyManager.tsx:171`)
- ✅ **[211]** FW — Logging defaults ship HotkeyManager DEBUG noise to production, and unparseable stacks silently drop even ERROR logs (`lib/lib/logging.ts:11`)
- ✅ **[212]** FW — storagePrefix is unvalidated and the post-login-redirect suffix is duplicated as a divergent literal (`lib/lib/mowsContext/MowsContext.tsx:827`)
- ✅ **[213]** FW — Hotkey conflicts resolve silently by object-key insertion order (`lib/lib/mowsContext/HotkeyManager.tsx:99`)
- ✅ **[214]** FW — loadThemeCSS appends a new <link> per theme switch — stylesheets accumulate without dedupe or removal (`lib/lib/themes.ts:7`)
- 🔶 **[215]** DEP — Double-Shipping: alle Heavy-Deps sind harte "dependencies", obwohl sie vollständig in dist/ gebundelt sind — jeder Consumer installiert ~450MB+ node_modules, die zur Laufzeit nie importiert werden (`package.json:80-142`)
- ✅ **[218]** DEP — 9,67MB Monaco-Worker-Assets landen als Orphans im Produktions-Build JEDES Consumers — auch bei reinem Button-Import (`e2e/treeshake/last-run-sizes.json:19-27`)
- ✅ **[219]** DEP — openingHours/types.ts bündelt die komplette opening_hours-Runtime — das "types"-Modul ist 749KB (119KB gzip) (`lib/components/dateTime/openingHours/types.ts:1`)
- ✅ **[220]** DEP — FileIcon inlined alle ~910 vscode-material-icons-SVGs als Data-URLs in ein einziges 1,38MB-Modul (274KB gzip) (`vite-plugins/fileIconsVirtual.ts:63-72`)
- ✅ **[221]** DEP — exports-Map exponiert kein "./package.json" — derselbe Fehler, den das eigene fileIconsVirtual-Plugin bei vscode-material-icons umschiffen muss (`package.json:35-53`)
- ✅ **[222]** DEP — Wildcard-Export "./*" macht jeden internen gehashten Chunk zur öffentlichen API; Deep-Imports von Komponenten laden zudem kein CSS (`package.json:49-52`)
- ✅ **[229]** DOC — Public exports SliderField and ErrorBoundary have no DocPage, no examples, and are invisible in the docs site (`lib/main.ts:337`)
- ✅ **[230]** DOC — registryIntegrity 'code shown == code that runs' gate silently skips 10 example registries (`src/examples/harness/registryIntegrity.test.ts:94`)
- ✅ **[231]** DOC — New enlarge affordance is half-wired: zero useExampleEnlarged consumers, example state lost on enlarge, and its motivating example rolls a duplicate dialog (`src/examples/harness/useExampleEnlarged.tsx:9`)
- ✅ **[232]** DOC — 11 DocPages render the RTL section as prose-only — no dir="rtl" ExampleCard and no skip-justification comment (`src/examples/imageEditor/ImageEditorDocPage.tsx:263`)
- ✅ **[234]** DOC — Hardcoded English strings in the doc harness (aria-labels + loading text) (`src/examples/harness/docPage/BehaviourList.tsx:121`)
- ✅ **[235]** DOC — TranslationsGuide teaches a raw-<button> + emoji-as-icon snippet that the library's own rules forbid (`src/guides/TranslationsGuide.tsx:334`)
- ✅ **[240]** PERF — First ~250 ms after decode renders the preview at edge 0 → a 1×1 canvas flash on every open (`lib/components/input/imageEditor/ImageEditor.tsx:658`)
- ✅ **[241]** REACT — Pointer interactions ignore pointercancel and pointerId — a cancelled or second touch leaves sticky drags and corrupts strokes (`lib/components/input/imageEditor/ImageEditor.tsx:2295`)
- ✅ **[243]** API — Dragging an existing heal-spot ring commits onEditsChange on every pointermove — floods the parent's undo/persistence (`lib/components/input/imageEditor/ImageEditor.tsx:1552`)
- ✅ **[245]** UX — Pan math ignores the straighten rotation and cover-scale; wheel zoom is not cursor-anchored (`lib/components/input/imageEditor/ImageEditor.tsx:2100`)
- ✅ **[251]** A11Y — Sidebar controls are 20-28px tall — far below the 44px touch-target rule, with no documented exemption (`lib/components/input/imageEditor/ImageEditor.tsx:2810`)
- ✅ **[252]** I18N — Raw data-model kind values ('black'/'blur') rendered untranslated in brush-stroke and region rows (`lib/components/input/imageEditor/ImageEditor.tsx:3110`)
- ✅ **[253]** I18N — Curves point aria-label cannot be localized — not part of ImageEditorStrings (`lib/components/input/imageEditor/ImageEditor.tsx:3520`)
- ✅ **[255]** UX — Two different slider-row patterns inside one component: raw Slider+span rows vs SliderField (`lib/components/input/imageEditor/ImageEditor.tsx:3048`)
- ✅ **[256]** A11Y — Canvas is labelled 'Editing menu' — wrong accessible name, duplicated with the sidebar's label (`lib/components/input/imageEditor/ImageEditor.tsx:2111`)
- ✅ **[257]** UX — Export has no busy state, allows double-trigger, and fails silently without onError (`lib/components/input/imageEditor/ImageEditor.tsx:919`)
- 🔶 **[259]** PERF — captureCurrentFrame leaks a blob object URL on every drag tick — never revoked (`lib/components/files/fileViewer/formats/videoViewer/VideoViewer.tsx:492`)
- 🔶 **[264]** API — chapterAt returns the LAST chapter for times before the first chapter, contradicting its own doc (`lib/components/files/fileViewer/formats/videoViewer/types.ts:84`)
- 🔶 **[265]** I18N — Hardcoded English error detail strings rendered in the error overlay bypass translation (`lib/components/files/fileViewer/formats/videoViewer/VideoViewer.tsx:269`)
- 🔶 **[266]** RULES — All control-bar buttons are 32px (size-8 icon-sm) — below the 44px touch-target rule, no documented exemption (`lib/components/files/fileViewer/formats/videoViewer/ControlBar.tsx:473`)
- 🔶 **[268]** A11Y — Image360Viewer puts aria-label on a role-less <div> — prohibited ARIA usage, viewer has no accessible name (`lib/components/files/fileViewer/formats/image360Viewer/Image360Viewer.tsx:268`)
- 🔶 **[269]** RULES — ImageViewer has no error or loading state — broken src renders a blank region (`lib/components/files/fileViewer/formats/imageViewer/ImageViewer.tsx:36`)
- 🔶 **[270]** RULES — FileViewer fallback renders unbounded dynamic text with no overflow handling (`lib/components/files/fileViewer/FileViewer.tsx:81`)
- 🔶 **[271]** A11Y — Toolbar mislabeled as "Seek" and volume tooltip mixes role="tooltip" with aria-hidden (`lib/components/files/fileViewer/formats/videoViewer/ControlBar.tsx:390`)
- ✅ **[281]** UX — Grid arrow-key off-by-ones make the first and last cells unreachable (`lib/components/list/ResourceList/rowHandlers/Grid.tsx:191`)
- ✅ **[283]** I18N — Hardcoded English UI strings: row-handler names and column-picker header bypass the translation system (`lib/components/list/ResourceList/rowHandlers/Column.tsx:227`)
- ✅ **[284]** API — Row handler instances are mutated with a list back-reference; wrong id in the not-found error (`lib/components/list/ResourceList/ResourceList.tsx:720`)
- ✅ **[285]** PERF — Column-resize onLayout calls forceUpdate once per column per pointer-move; scroll offset in state re-renders the whole tree per scroll event (`lib/components/list/ResourceList/rowHandlers/Column.tsx:146`)
- ✅ **[286]** FW — scrollToRow reaches into InfiniteLoader's private _listRef without a null guard (`lib/components/list/ResourceList/ResourceList.tsx:829`)
- ✅ **[295]** RULES — Raw <button> elements throughout MessageRow (reactions, quick-pick, retry, media attachments) bypass ui/ primitives; hover-toolbar targets are 20px (`lib/components/chat/Chat/MessageRow.tsx:408`)
- ✅ **[296]** I18N — Hardcoded English aria-label `More` on the message action menu — not even overridable via ChatStrings (`lib/components/chat/Chat/MessageRow.tsx:497`)
- ✅ **[297]** I18N — Count strings built by concatenation instead of interpolation — unlocalizable word order for the new-messages pill and read receipts (`lib/components/chat/Chat/Chat.tsx:526`)
- 🔶 **[298]** RULES — Chat animations ignore prefers-reduced-motion (rule 9) — no motion-reduce handling anywhere in the lib (`lib/components/chat/Chat/TypingIndicator.tsx:34`)
- ✅ **[299]** API — onSend rejection is swallowed as an unhandled promise rejection — user gets zero feedback on a failed send (`lib/components/chat/Chat/Composer.tsx:189`)
- ✅ **[302]** PERF — 159 KB emoji dataset is statically bundled into every Chat consumer, even with enableEmojiPicker=false (`lib/components/chat/Chat/Composer.tsx:16`)
- ✅ **[303]** PERF — No virtualization: all 1914 emoji buttons render eagerly on mount and re-render on every state change (`lib/components/input/emojiPicker/EmojiPicker.tsx:474`)
- ✅ **[304]** A11Y — Touch targets far below minimum: 14px clear-search button, ~30px emoji cells, 32px category tabs (`lib/components/input/emojiPicker/EmojiPicker.tsx:325`)
- ✅ **[307]** REACT — Scroll handler sets activeCategory to "recent" (not an EmojiCategoryId) — all tabs deselect near the top (`lib/components/input/emojiPicker/EmojiPicker.tsx:289`)
- ✅ **[308]** A11Y — Category tablist violates the ARIA tabs pattern: no arrow-key nav, no tabpanel wiring, non-tab child inside tablist (`lib/components/input/emojiPicker/EmojiPicker.tsx:341`)
- ✅ **[309]** A11Y — Skin-tone menu communicates selection by background color alone and has no translatable text labels (`lib/components/input/emojiPicker/EmojiPicker.tsx:400`)
- ✅ **[310]** API — onClose/Escape only works from the search input, contradicting the prop's documented contract (`lib/components/input/emojiPicker/EmojiPicker.tsx:200`)
- ✅ **[311]** UX — Search is unranked contains-matching; Enter selects the first arbitrary substring hit and the code comment overstates it (`lib/components/input/emojiPicker/emojiData.ts:131`)
- ✅ **[312]** RULES — Category smooth-scroll ignores prefers-reduced-motion (`lib/components/input/emojiPicker/EmojiPicker.tsx:269`)
- ✅ **[313]** I18N — Search row uses physical left/right utilities, so the layout does not mirror in RTL despite a shipped RTL example (`lib/components/input/emojiPicker/EmojiPicker.tsx:312`)
- ✅ **[314]** DOC — iconEmoji doc comment claims a lucide icon name but holds emoji characters; emoji-as-icons violates rule 5 (`lib/components/input/emojiPicker/emojiData.ts:34`)
- ✅ **[321]** I18N — Slot-button aria-labels interpolate day.toDateString() — hardcoded English date announced to every non-English screen-reader user (`lib/components/dateTime/scheduler/MonthView.tsx:107`)
- ✅ **[322]** UX — "Live" now-indicator and today-highlight are frozen at render time — no timer ever advances them (`lib/components/dateTime/scheduler/TimeGridView.tsx:76`)
- ✅ **[323]** I18N — Agenda week numbers use getISOWeek unconditionally — wrong week numbering for Sunday-start locales like en-US (`lib/components/dateTime/scheduler/AgendaView.tsx:81`)
- ✅ **[324]** UX — All-day band grows without bound — many all-day events push the time grid out of the viewport (`lib/components/dateTime/scheduler/TimeGridView.tsx:357`)
- ✅ **[325]** UX — clippedStart/clippedEnd are computed, documented and tested but never rendered — events cut off by minHour/maxHour look identical to events that start/end at the boundary (`lib/components/dateTime/scheduler/TimeGridView.tsx:428`)
- ✅ **[326]** API — MoveChange.allDay is dead API — every producer hardcodes false, and all-day items are immovable even with editable: true (`lib/components/dateTime/scheduler/types.ts:45`)
- ✅ **[327]** A11Y — startDrag's preventDefault on pointerdown suppresses click-focus in Chromium — mouse users can't click an event and then nudge it with arrow keys (`lib/components/dateTime/scheduler/TimeGridView.tsx:215`)
- ✅ **[328]** RULES — Event chips are 18-20px tall with no documented touch-target exemption (`lib/components/dateTime/scheduler/MonthView.tsx:135`)

## info (27)

- ✅ **[29]** REACT — Timeline: uncontrolled view-range re-clamp effect ignores minViewRangeMs changes (`lib/components/input/timeline/Timeline.tsx:452-464`)
- ✅ **[60]** REACT — DateTimeRangePicker writes refs during render (dragStateRef, handleDragEndRef) (`lib/components/dateTime/dateTimeRangePicker/DateTimeRangePicker.tsx:240`)
- ✅ **[61]** REACT — DateTimeRangePicker endpoint drag only ends on window pointerup — pointercancel leaves a ghost drag active (`lib/components/dateTime/dateTimeRangePicker/DateTimeRangePicker.tsx:315`)
- ✅ **[62]** REACT — ActionDisplay: index-as-key on the hotkey list plus unsubscribed action/hotkey reads in a PureComponent (`lib/components/actions/actionDisplay/ActionDisplay.tsx:76`)
- ✅ **[76]** RULES — Box-drawing characters (┌ ├ └) used as split-group icons instead of lucide icons (`lib/components/console/consoleManager/ConsoleManager.tsx:257`)
- ✅ **[85]** UX — Broken Tailwind class `bg-` on ResourceList column-resize handle (`lib/components/list/ResourceList/rowHandlers/Column.tsx:214`)
- ✅ **[95]** REACT — Composer.insertEmoji schedules side effects inside the setValue updater function (`lib/components/chat/Chat/Composer.tsx:237`)
- ✅ **[96]** REACT — Initial fit() rAF in the xterm bootstrap effect is never cancelled on unmount (`lib/components/console/terminal/XtermTerminal.tsx:89`)
- ✅ **[97]** REACT — ConsoleManager persistence bypasses MowsContext.storagePrefix with a hardcoded 'mows:console:' key (`lib/components/console/consoleManager/ConsoleManager.tsx:332`)
- ✅ **[121]** FW — GlobalContextMenu animation-strip list contains 7 dead Tailwind classes (invalid !variant: placement) (`lib/components/appShell/globalContextMenu/GlobalContextMenu.tsx:242`)
- ✅ **[126]** REACT — CommandPalette and PrimaryMenu re-register their action handler in componentDidUpdate on every update, spamming log.warn (`lib/components/appShell/commandPalette/CommandPalette.tsx:47`)
- ✅ **[132]** PERF — ExpandableCode tears down and recreates its ResizeObserver on every parent render (`lib/components/code/expandableCode/ExpandableCode.tsx:61`)
- ✅ **[153]** UX — Dialog and Sheet are different shadcn generations — inconsistent scrims and focus styles in the same modal family (`lib/components/ui/sheet.tsx:24`)
- ✅ **[160]** REACT — ResizablePanelGroup collectDefaults matches children by element type — wrapped panels break double-click reset, partially-found panels produce a wrong-length setLayout call (`lib/components/ui/resizable.tsx:22`)
- ✅ **[161]** REACT — Steps context value recreated every render and cloneElement prop injection silently misnumbers wrapped Steps (`lib/components/ui/steps.tsx:123`)
- ✅ **[162]** FW — DataTable forces TanStack's default 150px width onto every header cell even when column sizing is not configured (`lib/components/ui/data-table.tsx:84`)
- 🔶 **[175]** I18N — devPanel + devTools translation sections (40+ keys, both locales) are orphaned — no component consumes them and the devTools modal is never rendered (`lib/lib/languages.ts:212`)
- ✅ **[223]** DEP — Peer-Ranges: tailwindcss ist harter Peer, wird aber nirgends importiert; react ^19.1.1 schließt 19.0.x grundlos aus (`package.json:75-79`)
- ✅ **[224]** DEP — ESM-only exports ohne "default"/"require"-Condition: require()-Consumer bekommen ERR_PACKAGE_PATH_NOT_EXPORTED (`package.json:36-39`)
- ✅ **[236]** DOC — Dead harness component ExamplePage + stale CLAUDE.md claim that docs render through it (`src/examples/harness/ExamplePage.tsx:19`)
- ✅ **[246]** DOC — Docs example ships ground-truth console.log instrumentation firing on every edit (`src/examples/imageEditor/Default.tsx:37`)
- ✅ **[258]** API — Dead API surface: openEditor/closeEditor strings are required by the interface but never used (`lib/components/input/imageEditor/strings.ts:9`)
- 🔶 **[272]** DOC — Stale volume-scale comments: "0 – 1.5 (150 %)" and "= 66.67 %" contradict VOLUME_SLIDER_MAX = 4 (`lib/components/files/fileViewer/formats/videoViewer/ControlBar.tsx:341`)
- 🔶 **[273]** REACT — Image360Viewer: setState after unmount possible during src swap; FOV/navbar/inertia props silently ignored after mount (`lib/components/files/fileViewer/formats/image360Viewer/Image360Viewer.tsx:215`)
- ✅ **[300]** DOC — German code comments in MessageRow violate the English-only comments convention (`lib/components/chat/Chat/MessageRow.tsx:403`)
- ✅ **[315]** API — Default storagePrefix is a fixed cross-app key; Chat does not forward the app's storage namespace (`lib/components/input/emojiPicker/EmojiPicker.tsx:41`)
- ✅ **[329]** REACT — dragRef is written during render instead of in an effect (`lib/components/dateTime/scheduler/TimeGridView.tsx:145`)


# Widerlegte Findings (9)

In der adversarialen Verifikation als falsch erkannt — kein Fix nötig.

- **[46]** minor · RULES — KeyboardShortcutEditor uses react-icons (Material) instead of lucide-react — mixed icon languages in one surface (`lib/components/actions/keyboardShortcutEditor/KeyboardShortcutEditor.tsx:6`)
- **[84]** minor · RULES — ResourceList row handlers use react-icons (Fa/Bs/Io) instead of lucide-react (`lib/components/list/ResourceList/rowHandlers/Column.tsx:4`)
- **[99]** major · A11Y — Monaco-based CodeViewer creates a keyboard trap on every code block (no tabFocusMode) (`lib/components/code/codeViewer/MonacoCodeEditor.tsx:248`)
- **[225]** info · DEP — devDependency "link:../e2e-utils" zeigt auf ein aktuell nicht committetes Verzeichnis — frischer Clone/CI-`pnpm install --frozen-lockfile` bricht, bis components/e2e-utils mitcommittet ist (`package.json:155`)
- **[226]** critical · DOC — Every deep link into the docs site 404s in production (no SPA fallback for path-based routes) (`src/componentRoutes.ts:11`)
- **[233]** minor · DOC — react-icons used in the harness and imageEditor example instead of lucide-react (`src/examples/harness/ExampleCard.tsx:2`)
- **[254]** minor · RULES — Icons imported from react-icons/lu instead of lucide-react (`lib/components/input/imageEditor/ImageEditor.tsx:22`)
- **[267]** minor · REACT — ImageViewer uses lowercase `fetchpriority` + `undefined as never` although React 19 supports fetchPriority natively (`lib/components/files/fileViewer/formats/imageViewer/ImageViewer.tsx:41`)
- **[282]** minor · UX — isItemRangeLoaded never checks the last item of a shift-click range (`lib/components/list/ResourceList/ResourceList.tsx:414`)
