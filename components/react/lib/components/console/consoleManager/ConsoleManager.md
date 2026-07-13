# ConsoleManager

A VSCode-style console host. The component matches VSCode's terminal
panel model and layout 1-for-1 — confirmed against the upstream source
at
[`vs/workbench/contrib/terminal/browser/terminalTabsList.ts`](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/terminal/browser/terminalTabsList.ts)
and [`media/terminal.css`](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/terminal/browser/media/terminal.css):

- The **content area** is on the left. The **tab list** is on the right,
  with a draggable resize handle between them (`ResizableHandle`).
- Every terminal belongs to exactly one **group**. A group is a recursive
  split tree of terminal slots; all the terminals in a group are visible
  side-by-side at the same time (via nested `ResizablePanelGroup`s).
- Switching the active terminal in the tab list **switches which group is
  shown** in the content area. There is no "tabs stacked inside a pane"
  concept — that doesn't exist in VSCode.
- Split siblings within a group share one section in the tab list and
  carry box-drawing prefixes in their label (`┌ `, `├ `, `└ `) — exactly
  what VSCode emits in `renderElement`.

## Layout model

```ts
interface Group {
    id: string;
    layout: LayoutNode; // recursive
}

type LayoutNode = TerminalSlot | SplitNode;

interface TerminalSlot { kind: "terminal"; tabId: string }
interface SplitNode {
    kind: "split";
    direction: "horizontal" | "vertical";
    children: [LayoutNode, LayoutNode];
}
```

The component holds `groups: Group[]`, a single `activeTabId`, and a flat
`tabs: Record<id, Tab>` lookup. The active terminal's group is what
renders in the content area; the other groups stay mounted (kept
`visible/invisible` via CSS) so xterm scrollback / websocket state
survives every switch.

## Layout in the DOM

```
┌───────────────────────────────────────────────────────────────────┐
│                                       │                  [+] [v] │
│                                       ├───────────────────────────┤
│                                       │ │ Terminal 1              │
│   The active group renders here,      │                           │
│   recursively split into its slots    │   ┌ Terminal 2            │
│   via ResizablePanelGroup. Inactive   │ │ ├ Terminal 3            │
│   groups stay mounted but invisible.  │   └ Terminal 4            │
│                                       │                           │
│                                       │   Logs 1                  │
│                                       │                           │
└───────────────────────────────────────────────────────────────────┘
```

The thin `│` to the left of an active row is the 1-px `::before` accent
bar — same approach as VSCode's `.terminal-tabs-entry.is-active::before`
(absolute, `left:0`, `top:0`, `bottom:0`, `width:1px`).

## Props

| Prop                  | Type                          | Notes                                                                              |
| --------------------- | ----------------------------- | ---------------------------------------------------------------------------------- |
| `types`               | `readonly ConsoleType[]`      | Registered console kinds. Order drives the new-terminal menu order.                |
| `defaultTypeId`       | `string`                      | Type opened by the bare `+` button and seeded into split siblings.                  |
| `initialTabs`         | `readonly InitialTab[]`       | One top-level group per seeded entry — same as clicking `+` once per seed.         |
| `tabListDefaultSize`  | `number`                      | Initial right-panel width, percent. Default `22`.                                   |
| `tabListMinSize`      | `number`                      | Min right-panel width, percent. Default `14`.                                       |
| `tabListMaxSize`      | `number`                      | Max right-panel width, percent. Default `45`.                                       |
| `className` / `style` | standard                      | Applied to the outer wrapper (rounded, bordered, full-height).                      |

```ts
interface ConsoleType {
    id: string;
    label: string;
    icon?: LucideIcon;
    render: () => ReactNode;
    defaultName?: (ordinal: number) => string;
}
```

## Interactions

- **New terminal** — toolbar `+` opens `defaultTypeId` as a brand-new
  top-level group. With > 1 type, a chevron next to `+` picks the
  type.
- **Switch terminal** — single-click a row. The active terminal's group
  is what shows in the content area.
- **Rename** — double-click a row. Enter commits, Escape cancels.
  Click outside also commits. Also available from the right-click
  context menu.
- **Split** — hover a row → the `⊞` action button at the right of the
  row adds a sibling terminal **inside the same group** (matches
  VSCode `createTerminal({ location: { parentTerminal: instance } })`).
  Also available from the right-click context menu as **Split
  Terminal**.
- **Kill** — hover a row → the trash icon next to Split closes that
  one terminal. Closing the last terminal of a group drops the group.
  Also available from the right-click context menu as **Kill
  Terminal**.
- **Right-click a row** — `Rename` · `Split Terminal` · `Kill
  Terminal` (mirrors the in-VSCode context menu for terminal rows).
- **Drag-reorder within a group** — drag a row up/down over another
  row. The drop indicator's half (top/bottom) controls whether the
  source ends up as the `before` or `after` child of the resulting
  split.
- **Drag cross-group** — drag a row onto a row in a different group.
  The terminal is plucked from its source group's layout (any
  surrounding `SplitNode` collapses; an empty group is dropped) and
  grafted into the target group as a horizontal split sibling of the
  target row.
- **Resize the tab list** — drag the vertical handle between content
  and tab list.
- **Keyboard** — the tab list follows the WAI-ARIA tabs pattern with a
  roving tabindex: exactly one row is in the page tab order.
  `ArrowUp`/`ArrowDown` move focus (and activation) between rows and
  wrap at the ends; `Home`/`End` jump to the first/last row;
  `Enter`/`Space` activate the focused row; `F2` starts a rename;
  `Delete` closes the focused terminal. Because the row is a real focus
  target, `Shift+F10` / the Menu key opens the same right-click context
  menu.
- **Keyboard reorder** — `Alt+ArrowUp` / `Alt+ArrowDown` move the
  focused tab one step in the flat list (crossing a group boundary moves
  it into the neighbour's group), mirroring drag reordering. The context
  menu also offers **Move Up** / **Move Down** for pointer users who
  can't drag.

## Wiring example

```tsx
import { ConsoleManager, LogView, Terminal } from "@my-own-web-services/react-components";
import { ScrollText, TerminalSquare } from "lucide-react";

<ConsoleManager
    types={[
        {
            id: `terminal`,
            label: `Terminal`,
            icon: TerminalSquare,
            render: () => <Terminal />
        },
        {
            id: `logs`,
            label: `Logs`,
            icon: ScrollText,
            render: () => <LogView lines={[]} />
        }
    ]}
    defaultTypeId={`terminal`}
    initialTabs={[{ typeId: `terminal` }]}
    className={`h-96`}
/>;
```

`render` is called once per terminal slot and the result stays mounted
for the slot's lifetime — switching groups, splitting, or moving the
terminal across groups never unmounts the body, so xterm keeps its
scrollback and any websocket-backed console keeps its connection.

This is enforced structurally: each body is rendered exactly once, via a
React portal, into a **stable per-tab host `<div>`** the component owns
for the tab's whole lifetime. The split-tree skeleton only renders empty
mount-point slots; a callback ref imperatively `appendChild`s the stable
host into whichever slot the current layout produces. Splitting, closing
a sibling, or moving a tab across groups therefore only **re-parents**
the host in the DOM (a move that preserves the whole subtree) instead of
remounting it — the portal container never changes, so React never
tears the body down. See the `persistent terminal bodies (REACT)` tests
for the same-node-identity guarantee.

## Theming

All colours are theme tokens — no hardcoded values:

- Outer chrome: `bg-background`, `border-border`, `text-foreground`.
- Tab list panel: `bg-sidebar`, `text-sidebar-foreground`.
- Hover row: `bg-sidebar-accent/40` foreground bumped to
  `text-sidebar-foreground`.
- Active row: `bg-sidebar-accent`, `text-sidebar-accent-foreground`,
  plus a 1-px `::before` accent on the left using `bg-primary`.
- Drop indicator: a 2-px `bg-primary` strip above / below the target
  row.
- Group separator: subtle 1-px `border-sidebar-border/50` between
  groups in the tab list (groups don't carry a label header — they're
  defined visually by this divider plus the box-drawing prefix on
  split siblings).

## Documented exemptions

### Dense, pointer-primary chrome (touch-target density)

ConsoleManager reproduces VSCode's terminal panel 1-for-1, which is a
dense, pointer-primary surface. The following controls are **below the
44px WCAG 2.5.5 minimum by design** and are covered by the same
"dense, pointer-primary controls" exemption documented in
`CLAUDE.md` → _Touch-target density exemption_:

- **Per-row Split / Kill buttons** — `Button size="icon-xs"` (`size-4`,
  16px). They sit shoulder-to-shoulder at the row end; a 44px hit area
  would overlap and cover the tab label. Every action they expose is
  also reachable without the pointer: `F2`/`Delete` on the focused row,
  the right-click context menu (`Split Terminal` / `Kill Terminal`),
  and — for reordering — `Alt+ArrowUp/Down` plus the menu's
  `Move Up`/`Move Down`.
- **Toolbar `+` and type-picker chevron** — `size-6` (24px) in the
  32px-tall toolbar band. Widening them to 44px would break the
  VSCode-parity toolbar height.
- **Tab rows** — `h-[22px]` (22px). The row is a real focus target
  (roving tabindex, visible `focus-visible` ring); keyboard users
  operate the whole list without needing a tall hit area.

Every one of these stays keyboard-focusable with a visible focus ring
and meets the WCAG 2.5.8 AA (24px target-spacing) intent via adjacent
spacing and the full keyboard/context-menu alternative set above.

### Box-drawing split prefixes (icon rule)

Split siblings carry the literal box-drawing prefixes `┌ ` / `├ ` / `└ `
in their label — matching VSCode's `renderElement`, which prepends the
same glyphs to the terminal name. This is a **deliberate, documented
exemption** to the "no Unicode/ASCII characters as UI elements" rule:
the glyphs are a 1-for-1 reproduction of the upstream tree indicator,
they render inside an `aria-hidden` span (so AT never announces them),
and the split relationship is *also* conveyed structurally by the group
separator border and the shared tab-list section — the prefix is not the
sole signal. Replacing them with lucide icons or CSS-drawn borders would
diverge visually from the VSCode source this component intentionally
mirrors.

## Defined behaviour

| Statement                                                                                  | Test                                                                                       |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Each seeded `initialTab` becomes its own top-level group (matches VSCode `+`).             | `renders one top-level group per seeded initial tab (VSCode model: + per terminal)`         |
| Toolbar `+` always opens a NEW top-level group, not a sibling.                             | `+ opens a new top-level group (not a tab in an existing group)`                            |
| Per-row split adds a sibling **inside the same group**.                                    | `per-row Split adds a sibling inside the same group (VSCode createTerminal with parentTerminal)` |
| Split siblings carry the VSCode `┌ / ├ / └` box-drawing prefix on their label.             | `split siblings within a group get box-drawing prefixes (┌ … └) just like VSCode's renderElement` |
| Single-terminal groups carry no prefix.                                                    | `single-terminal groups carry no prefix`                                                    |
| Active row carries a 1-px left accent bar via `::before` (matches VSCode terminal.css).    | `active row carries the VSCode-style left accent indicator (::before bar via CSS)`          |
| Killing the active terminal falls back to a sensible neighbour.                            | `hover Kill closes the terminal and falls back to a sensible neighbour`                     |
| Killing the last terminal of a group drops the group entirely.                             | `closing the last terminal in a group drops the group entirely`                             |
| Double-click → rename → Enter commits.                                                     | `double-click → rename → Enter commits the new name`                                        |
| With > 1 type the toolbar shows a chevron picker next to `+`.                              | `shows the type-picker chevron when more than one console type is registered`               |
| All groups' bodies stay mounted so xterm state survives switches.                          | `keeps all group bodies mounted so xterm state survives a group switch`                     |
| Drag a sibling onto another in the same group rewires the split tree.                      | `drag-reorder: dragging a sibling onto another in the same group rewires the split tree`    |
| Drag a terminal across groups collapses the empty source group.                            | `drag cross-group: pulling a terminal out of one group into another collapses the empty source group` |
| Roving tabindex; ArrowDown moves the active tab; Delete closes; F2 renames.                | `applies a roving tabindex and ArrowDown moves the active tab to the next row`              |
| Alt+ArrowUp/Down reorders the focused tab (keyboard alternative to drag).                  | `Alt+ArrowDown reorders the focused tab (keyboard alternative to drag)`                     |
| Splitting a terminal preserves the exact same body DOM node (no remount).                  | `splitting a terminal preserves its body DOM node (no remount)`                             |
| Structurally-malformed persisted state falls back to the seed instead of crash-looping.    | `discards structurally-malformed persisted layouts without crashing the constructor`        |
