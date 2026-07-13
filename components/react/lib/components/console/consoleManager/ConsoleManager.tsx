import {
    ChevronDown,
    ChevronUp,
    Plus,
    SplitSquareHorizontal,
    Trash2,
    type LucideIcon
} from "lucide-react";
import {
    PureComponent,
    createRef,
    type CSSProperties,
    type DragEvent,
    type KeyboardEvent as ReactKeyboardEvent,
    type ReactNode,
    type RefObject
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger
} from "@/components/ui/context-menu";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
    ResizableHandle,
    ResizablePanel,
    ResizablePanelGroup
} from "@/components/ui/resizable";
import type { Translation } from "@/lib/languages";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";

// VSCode-style console host. Source-derived layout from
// `vscode/src/vs/workbench/contrib/terminal/browser/terminalTabsList.ts`
// and `…/media/terminal.css`:
//   • Right-side flat list of all terminals, grouped by "terminal group"
//   • A group's split siblings get a box-drawing prefix in the label
//     (┌ / ├ / └) — VSCode uses ASCII art, not CSS indent
//   • Active terminal carries a 1px `::before` accent bar on the left
//   • Per-row Split + Kill icons appear only on row hover / focus-within
//   • Switching tabs in the list switches which group is shown in the
//     content area; the content area shows the active group's split
//     tree side-by-side via ResizablePanelGroup
//
// Notes vs. our previous "tabs stacked inside a leaf" model:
//   • We dropped tab stacking — VSCode has no equivalent. Each entry
//     in the list IS a terminal that lives in exactly one slot in its
//     group's layout. Multiple terminals in the same group are always
//     visible together (via splits), never overlaid.
//   • `+` opens a brand-new top-level group (matches VSCode `+`).
//     Per-row "Split" creates a sibling slot inside the existing
//     group (matches VSCode `splitInstance`).

/**
 * A console "type": one registered console kind the manager can spawn
 * terminals of. The `render` callback is invoked once per terminal
 * and the result is mounted for the lifetime of that terminal — bodies
 * survive group switches so xterm scrollback / websocket state is
 * preserved.
 */
/** Per-call context handed to `ConsoleType.render`. */
export interface ConsoleRenderContext {
    /** Stable tab id assigned by the manager. Survives reloads when
     *  `persistenceKey` is set, which lets consumers key a remote
     *  session (tmux name, etc.) off it so the underlying process
     *  outlives the websocket. */
    readonly tabId: string;
}

export interface ConsoleType {
    /** Stable id used inside the layout state. Must be unique. */
    readonly id: string;
    /** Visible label in the "new terminal" menu. */
    readonly label: string;
    /** Optional icon shown in the menu and on each row. */
    readonly icon?: LucideIcon;
    /** Render the terminal's body. Called once per terminal instance.
     *  Receives a `ConsoleRenderContext` so the consumer can derive a
     *  stable per-tab id (used by backends that wrap the remote process
     *  in tmux/screen for reload-survives session persistence). */
    readonly render: (ctx: ConsoleRenderContext) => ReactNode;
    /**
     * Per-type name generator for new terminals. Receives the 1-based
     * ordinal so multiple terminals get unique names
     * (`Terminal 1`, `Terminal 2`, …). Defaults to `label + ordinal`.
     */
    readonly defaultName?: (ordinal: number) => string;
}

export interface ConsoleManagerProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    /** Console kinds the manager can open. Order drives the menu order. */
    readonly types: readonly ConsoleType[];
    /**
     * Id of the type opened when the user clicks `+` without picking
     * a kind, and used to seed a sibling split. Defaults to `types[0].id`.
     */
    readonly defaultTypeId?: string;
    /** Terminals opened on mount, each as its own top-level group. */
    readonly initialTabs?: readonly InitialTab[];
    /** Default width of the right-side tab list, in percent. Default 22. */
    readonly tabListDefaultSize?: number;
    /** Min width of the right-side tab list, in percent. Default 14. */
    readonly tabListMinSize?: number;
    /** Max width of the right-side tab list, in percent. Default 45. */
    readonly tabListMaxSize?: number;
    /**
     * When set, the tab list + split layout is persisted to
     * `localStorage` under `${MowsContext.storagePrefix}:console:${persistenceKey}`.
     * On the next mount the manager rehydrates from that key, so the
     * user's tabs and group splits survive page reloads. Tabs whose
     * `typeId` is no longer registered get dropped silently; if the
     * whole stored layout becomes empty the manager falls back to
     * `initialTabs`. The terminal content itself is per-instance and is
     * not persisted — every tab gets a fresh `render()` (and, in
     * practice, a fresh socket) on rehydrate.
     */
    readonly persistenceKey?: string;
}

export interface InitialTab {
    readonly typeId: string;
    /** Override the auto-generated name. */
    readonly name?: string;
}

interface Tab {
    readonly id: string;
    readonly typeId: string;
    readonly name: string;
}

interface TerminalSlot {
    readonly kind: `terminal`;
    readonly tabId: string;
}

interface SplitNode {
    readonly kind: `split`;
    readonly id: string;
    readonly direction: `horizontal` | `vertical`;
    readonly children: readonly [LayoutNode, LayoutNode];
}

type LayoutNode = TerminalSlot | SplitNode;

interface Group {
    readonly id: string;
    readonly layout: LayoutNode;
}

const DRAG_MIME = `application/x-mows-console-tab`;

interface DragPayload {
    readonly tabId: string;
}

/** Drop position relative to the row that the cursor is hovering over. */
type DropPosition = `before` | `after`;

interface DropIndicator {
    readonly tabId: string;
    readonly position: DropPosition;
}

interface State {
    readonly groups: readonly Group[];
    readonly activeTabId: string | null;
    readonly tabs: { readonly [tabId: string]: Tab };
    readonly renamingTabId: string | null;
    readonly dropIndicator: DropIndicator | null;
}

const genId = (prefix: string): string =>
    `${prefix}_${Math.random().toString(36).slice(2, 10)}`;

// Stable DOM ids that wire the WAI-ARIA tabs pattern together: each tab
// row's `id` is referenced by its group pane's `aria-labelledby`, and each
// tab row's `aria-controls` points at its group pane's `id` (A11Y).
const tabDomId = (tabId: string): string => `console-tab-${tabId}`;
const paneDomId = (groupId: string): string => `console-pane-${groupId}`;

// ---------------------------------------------------------------------
// Layout helpers — pure tree transformations.
// ---------------------------------------------------------------------

const findSlotInLayout = (
    node: LayoutNode,
    tabId: string
): TerminalSlot | null => {
    if (node.kind === `terminal`) return node.tabId === tabId ? node : null;
    return (
        findSlotInLayout(node.children[0], tabId) ??
        findSlotInLayout(node.children[1], tabId)
    );
};

const findGroupOfTab = (
    groups: readonly Group[],
    tabId: string
): Group | undefined =>
    groups.find((g) => findSlotInLayout(g.layout, tabId) !== null);

const replaceSlotInLayout = (
    node: LayoutNode,
    tabId: string,
    replacement: LayoutNode
): LayoutNode => {
    if (node.kind === `terminal`) {
        return node.tabId === tabId ? replacement : node;
    }
    const next0 = replaceSlotInLayout(node.children[0], tabId, replacement);
    const next1 = replaceSlotInLayout(node.children[1], tabId, replacement);
    if (next0 === node.children[0] && next1 === node.children[1]) return node;
    return { ...node, children: [next0, next1] };
};

// Remove a terminal slot from a layout, collapsing any surrounding
// `SplitNode` whose other child takes its slot. Returns null when the
// entire layout has been consumed (group is empty).
const removeSlotFromLayout = (
    node: LayoutNode,
    tabId: string
): LayoutNode | null => {
    if (node.kind === `terminal`) return node.tabId === tabId ? null : node;
    const next0 = removeSlotFromLayout(node.children[0], tabId);
    const next1 = removeSlotFromLayout(node.children[1], tabId);
    if (next0 === null && next1 === null) return null;
    if (next0 === null) return next1;
    if (next1 === null) return next0;
    if (next0 === node.children[0] && next1 === node.children[1]) return node;
    return { ...node, children: [next0, next1] };
};

const flattenLayout = (node: LayoutNode, out: TerminalSlot[]): void => {
    if (node.kind === `terminal`) {
        out.push(node);
        return;
    }
    flattenLayout(node.children[0], out);
    flattenLayout(node.children[1], out);
};

const groupTerminals = (group: Group): TerminalSlot[] => {
    const out: TerminalSlot[] = [];
    flattenLayout(group.layout, out);
    return out;
};

/**
 * VSCode-style box-drawing prefix for split siblings. Mirrors the
 * exact strings used in vscode's `terminalTabsList.ts` (`renderElement`
 * builds `┌ ` / `├ ` / `└ ` from `terminalInstances.indexOf` against
 * the group's terminal list). Single-terminal groups get no prefix.
 */
const groupPrefix = (index: number, total: number): string => {
    if (total <= 1) return ``;
    if (index === 0) return `┌ `;
    if (index === total - 1) return `└ `;
    return `├ `;
};

const buildDefaultName = (
    type: ConsoleType,
    existingNames: ReadonlySet<string>
): string => {
    const make = type.defaultName ?? ((n: number) => `${type.label} ${n}`);
    // Walk integers in order until we find an unused name. The Set lookup
    // is O(1); worst case is O(n+1) probes for n existing names, which is
    // already the minimum work required. No magic ceiling, no Date.now()
    // fallback that could collide (SLOP-26).
    for (let i = 1; ; i += 1) {
        const candidate = make(i);
        if (!existingNames.has(candidate)) return candidate;
    }
};

// ---------------------------------------------------------------------
// Component.
// ---------------------------------------------------------------------

const initialState = (props: ConsoleManagerProps): State => {
    const tabs: Record<string, Tab> = {};
    const groups: Group[] = [];
    const names = new Set<string>();
    for (const seed of props.initialTabs ?? []) {
        const type = props.types.find((t) => t.id === seed.typeId);
        if (!type) continue;
        const name = seed.name ?? buildDefaultName(type, names);
        const tabId = genId(`tab`);
        tabs[tabId] = { id: tabId, typeId: type.id, name };
        names.add(name);
        // Each seeded tab becomes its own top-level group — same as
        // clicking `+` once per seed in VSCode.
        groups.push({
            id: genId(`grp`),
            layout: { kind: `terminal`, tabId }
        });
    }
    const firstSlot = groups[0]
        ? groupTerminals(groups[0])[0]?.tabId ?? null
        : null;
    return {
        groups,
        activeTabId: firstSlot,
        tabs,
        renamingTabId: null,
        dropIndicator: null
    };
};

// ---------------------------------------------------------------------
// Persistence — JSON-roundtrip of the bits that should survive a reload.
// Transient UI state (renamingTabId, dropIndicator) is deliberately
// excluded so a refresh never re-opens the rename popover or paints
// a stale drop indicator.
// ---------------------------------------------------------------------

interface PersistedState {
    readonly groups: readonly Group[];
    readonly activeTabId: string | null;
    readonly tabs: { readonly [tabId: string]: Tab };
}

// Namespacing strategy (REACT-97):
//   • The constructor hydrates before `static contextType` is available
//     (`this.context` is only guaranteed from `componentDidMount`), so the
//     very first render can only key off props. It uses the legacy,
//     un-prefixed key so an existing persisted layout still hydrates on the
//     first paint.
//   • On mount we learn `MowsContext.storagePrefix` and migrate the value
//     to a per-app key `${storagePrefix}:console:${persistenceKey}`,
//     deleting the legacy key. Every subsequent read/write uses the
//     prefixed key. This stops two MOWS apps that share an origin and a
//     `persistenceKey` from reading each other's console layouts, matching
//     the `storagePrefix` isolation the rest of the library enforces.
const LEGACY_STORAGE_PREFIX = `mows`;

const buildStorageKey = (
    persistenceKey: string,
    storagePrefix: string = LEGACY_STORAGE_PREFIX
): string => `${storagePrefix}:console:${persistenceKey}`;

const serializeState = (state: State): PersistedState => ({
    groups: state.groups,
    activeTabId: state.activeTabId,
    tabs: state.tabs
});

// Drop any layout slot whose tabId no longer exists, and collapse
// resulting one-armed splits. Returns null when the whole subtree
// disappears so the caller can prune the parent.
//
// The input comes straight from `JSON.parse` of a persisted (and
// therefore fully untrusted — schema drift, hand-editing, a different
// app version) value, so every node is validated structurally before
// its fields are read. Anything that isn't a well-formed terminal or
// split node collapses to `null` instead of throwing (REACT-88).
const pruneLayout = (
    node: unknown,
    validTabIds: ReadonlySet<string>
): LayoutNode | null => {
    if (!node || typeof node !== `object`) return null;
    const candidate = node as {
        kind?: unknown;
        tabId?: unknown;
        id?: unknown;
        direction?: unknown;
        children?: unknown;
    };
    if (candidate.kind === `terminal`) {
        return typeof candidate.tabId === `string` &&
            validTabIds.has(candidate.tabId)
            ? { kind: `terminal`, tabId: candidate.tabId }
            : null;
    }
    if (candidate.kind === `split`) {
        if (!Array.isArray(candidate.children) || candidate.children.length !== 2) {
            return null;
        }
        const left = pruneLayout(candidate.children[0], validTabIds);
        const right = pruneLayout(candidate.children[1], validTabIds);
        if (left && right) {
            const direction =
                candidate.direction === `vertical` ? `vertical` : `horizontal`;
            const id =
                typeof candidate.id === `string` ? candidate.id : genId(`split`);
            return { kind: `split`, id, direction, children: [left, right] };
        }
        return left ?? right ?? null;
    }
    return null;
};

const hydrateFromStorage = (
    props: ConsoleManagerProps,
    storagePrefix?: string
): State | null => {
    if (!props.persistenceKey) return null;
    if (typeof window === `undefined`) return null;
    const key = buildStorageKey(props.persistenceKey, storagePrefix);
    let raw: string | null = null;
    try {
        raw = window.localStorage.getItem(key);
    } catch {
        return null;
    }
    if (!raw) return null;
    // Everything below runs on fully untrusted, possibly schema-drifted
    // JSON. A single malformed node used to throw a TypeError inside the
    // constructor, which crashes the whole React tree — and because the
    // bad value stayed in localStorage it crash-looped on every reload
    // (REACT-88). Wrap the entire hydrate body: on any failure we drop
    // the corrupt key and fall back to `initialTabs` so the next mount
    // starts clean.
    try {
        const parsed = JSON.parse(raw) as Partial<PersistedState> | null;
        if (!parsed || typeof parsed !== `object`) return null;
        const knownTypeIds = new Set(props.types.map((t) => t.id));
        const validTabs: Record<string, Tab> = {};
        const rawTabs =
            parsed.tabs && typeof parsed.tabs === `object` ? parsed.tabs : {};
        for (const [tabId, tab] of Object.entries(rawTabs)) {
            if (!tab || typeof tab !== `object`) continue;
            if (typeof tab.typeId !== `string` || typeof tab.name !== `string`) {
                continue;
            }
            if (!knownTypeIds.has(tab.typeId)) continue;
            validTabs[tabId] = { id: tabId, typeId: tab.typeId, name: tab.name };
        }
        const validTabIds = new Set(Object.keys(validTabs));
        const groups: Group[] = [];
        const rawGroups = Array.isArray(parsed.groups) ? parsed.groups : [];
        for (const group of rawGroups) {
            if (!group || typeof group !== `object`) continue;
            const pruned = pruneLayout(group.layout, validTabIds);
            if (pruned) {
                groups.push({
                    id: typeof group.id === `string` ? group.id : genId(`grp`),
                    layout: pruned
                });
            }
        }
        if (groups.length === 0) return null;
        const activeTabId =
            typeof parsed.activeTabId === `string` &&
            validTabIds.has(parsed.activeTabId)
                ? parsed.activeTabId
                : groupTerminals(groups[0])[0]?.tabId ?? null;
        return {
            groups,
            activeTabId,
            tabs: validTabs,
            renamingTabId: null,
            dropIndicator: null
        };
    } catch {
        // Corrupt / incompatible persisted value — drop it so the next
        // mount starts clean instead of crash-looping.
        try {
            window.localStorage.removeItem(key);
        } catch {
            /* storage disabled — nothing else we can do. */
        }
        return null;
    }
};

const writeToStorage = (
    state: State,
    persistenceKey: string,
    storagePrefix?: string
): void => {
    if (typeof window === `undefined`) return;
    const key = buildStorageKey(persistenceKey, storagePrefix);
    try {
        if (state.groups.length === 0) {
            window.localStorage.removeItem(key);
            return;
        }
        window.localStorage.setItem(key, JSON.stringify(serializeState(state)));
    } catch {
        // Quota exceeded / storage disabled — silently ignore; the
        // running UI keeps working, only persistence is degraded.
    }
};

export default class ConsoleManager extends PureComponent<
    ConsoleManagerProps,
    State
> {
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;

    private renameInputRef: RefObject<HTMLInputElement | null> =
        createRef<HTMLInputElement | null>();

    /** The tab list container — used to move roving focus between rows. */
    private tabListRef: RefObject<HTMLDivElement | null> =
        createRef<HTMLDivElement | null>();

    /** In-flight drag mirror — the DataTransfer is read-only until drop. */
    private dragPayload: DragPayload | null = null;

    // -----------------------------------------------------------------
    // Persistent terminal bodies (REACT-86).
    //
    // Each terminal body is rendered exactly once, via a React portal,
    // into a *stable* host `<div>` that this component owns for the tab's
    // whole lifetime (`bodyHosts`). The portal container never changes,
    // so React never unmounts the body. To show the body in the right
    // place, we imperatively `appendChild` that stable host into whatever
    // slot mount-point the current layout renders (`slotRefCallbacks`).
    // Splitting, closing a sibling, or moving a tab across groups only
    // re-parents the host in the DOM — a move that preserves the entire
    // subtree — instead of remounting it. That keeps xterm scrollback and
    // websocket sessions alive, which is the component's core promise.
    // -----------------------------------------------------------------

    /** Stable per-tab portal container. Created lazily, reused forever. */
    private bodyHosts = new Map<string, HTMLDivElement>();

    /**
     * Memoised terminal body ReactNodes (REACT-87). `ConsoleType.render`
     * documents a factory contract — "called once per terminal instance" —
     * so a consumer may allocate per-terminal resources (a WebSocket, an
     * xterm instance) directly inside `render`. We therefore call it exactly
     * once per tab lifetime and cache the returned node here; every
     * subsequent ConsoleManager re-render (drag-over, rename keystroke,
     * activation) reuses the cached node instead of re-invoking the factory.
     * Entries are dropped in `pruneBodyHosts` when their tab closes.
     */
    private renderedBodies = new Map<string, ReactNode>();

    /** Memoised, identity-stable slot ref callbacks (one per tab id). */
    private slotRefCallbacks = new Map<
        string,
        (el: HTMLDivElement | null) => void
    >();

    private getBodyHost = (tabId: string): HTMLDivElement | null => {
        if (typeof document === `undefined`) return null;
        let host = this.bodyHosts.get(tabId);
        if (!host) {
            host = document.createElement(`div`);
            host.style.width = `100%`;
            host.style.height = `100%`;
            host.setAttribute(`data-console-body`, tabId);
            this.bodyHosts.set(tabId, host);
        }
        return host;
    };

    /**
     * Identity-stable callback ref for a slot mount-point. When the
     * layout re-renders a leaf at a new tree position, React unmounts the
     * old mount-point (calls this with `null`) and mounts the new one
     * (calls this with the element). We re-parent the stable host into
     * the live mount-point — never recreating the body.
     */
    private getSlotRef = (
        tabId: string
    ): ((el: HTMLDivElement | null) => void) => {
        let cb = this.slotRefCallbacks.get(tabId);
        if (!cb) {
            cb = (el: HTMLDivElement | null): void => {
                if (!el) return;
                const host = this.getBodyHost(tabId);
                if (host && host.parentElement !== el) {
                    el.appendChild(host);
                }
            };
            this.slotRefCallbacks.set(tabId, cb);
        }
        return cb;
    };

    /** Drop hosts + cached callbacks for tabs that no longer exist. */
    private pruneBodyHosts = (): void => {
        const live = this.state.tabs;
        for (const tabId of [...this.bodyHosts.keys()]) {
            if (!live[tabId]) {
                const host = this.bodyHosts.get(tabId);
                host?.parentElement?.removeChild(host);
                this.bodyHosts.delete(tabId);
                this.slotRefCallbacks.delete(tabId);
                this.renderedBodies.delete(tabId);
            }
        }
    };

    /**
     * The `storagePrefix` used for every persistence read/write. The
     * constructor can't see the context yet, so it starts undefined
     * (legacy `mows:` key); `componentDidMount` fills it in from
     * `MowsContext.storagePrefix` and migrates the legacy key (REACT-97).
     */
    private effectiveStoragePrefix: string | undefined = undefined;

    constructor(props: ConsoleManagerProps) {
        super(props);
        this.state = hydrateFromStorage(props) ?? initialState(props);
    }

    componentDidMount = () => {
        const key = this.props.persistenceKey;
        if (!key) return;
        // Now that the context is available, switch persistence to the
        // per-app prefixed key and migrate any value written under the
        // legacy un-prefixed key (REACT-97).
        const prefix = this.context?.storagePrefix;
        if (prefix && prefix !== LEGACY_STORAGE_PREFIX) {
            this.effectiveStoragePrefix = prefix;
            this.migrateLegacyStorageKey(key, prefix);
        }
        // Persist the *seeded* state on first mount — without this the
        // initial `initialTabs` layout never reaches localStorage, so
        // a page reload regenerates fresh tab ids (different
        // `tabId`s) and any sessionId-keyed backend (tmux, etc.)
        // can't reattach to the original sessions.
        writeToStorage(this.state, key, this.effectiveStoragePrefix);
    };

    /**
     * One-shot move of a persisted layout from the legacy un-prefixed key
     * to the per-app prefixed key. If both exist the prefixed key wins
     * (it's the app's own namespace); the legacy key is always removed so
     * a sibling app on the same origin can't read it (REACT-97).
     */
    private migrateLegacyStorageKey = (
        persistenceKey: string,
        prefix: string
    ): void => {
        if (typeof window === `undefined`) return;
        const legacyKey = buildStorageKey(persistenceKey);
        const prefixedKey = buildStorageKey(persistenceKey, prefix);
        if (legacyKey === prefixedKey) return;
        try {
            const legacyValue = window.localStorage.getItem(legacyKey);
            if (legacyValue !== null) {
                if (window.localStorage.getItem(prefixedKey) === null) {
                    window.localStorage.setItem(prefixedKey, legacyValue);
                    // Re-hydrate from the migrated value so the mounted
                    // tree matches what future reloads will read.
                    const migrated = hydrateFromStorage(this.props, prefix);
                    if (migrated) this.setState(migrated);
                }
                window.localStorage.removeItem(legacyKey);
            }
        } catch {
            // Storage disabled — nothing to migrate.
        }
    };

    componentDidUpdate = (
        _prevProps: ConsoleManagerProps,
        prevState: State
    ) => {
        if (prevState.tabs !== this.state.tabs) {
            this.pruneBodyHosts();
        }
        const key = this.props.persistenceKey;
        if (!key) return;
        if (
            prevState.groups !== this.state.groups ||
            prevState.tabs !== this.state.tabs ||
            prevState.activeTabId !== this.state.activeTabId
        ) {
            writeToStorage(this.state, key, this.effectiveStoragePrefix);
        }
    };

    /**
     * The translated `consoleManager` label section. ConsoleManager is
     * the most-rendered surface in the doc-page harness and several tests
     * stub the component without a MowsProvider, so we fall back to English
     * defaults when no context is present — the no-context branch still
     * renders something a user can operate instead of throwing.
     */
    private cmLabels = (): Translation[`consoleManager`] =>
        this.context?.t.consoleManager ?? {
            split: `Split`,
            kill: `Kill`,
            rename: `Rename`,
            splitTerminal: `Split Terminal`,
            killTerminal: `Kill Terminal`,
            moveUp: `Move Up`,
            moveDown: `Move Down`,
            newConsole: `New {label}`,
            openNewConsoleOfType: `Open new console of a specific type`,
            noTerminals: `No terminals`,
            noTerminalsOpen: `No terminals open — press + to start one.`,
            renameTerminal: `Terminal name`
        };

    private getType = (typeId: string): ConsoleType | undefined =>
        this.props.types.find((t) => t.id === typeId);

    private getDefaultType = (): ConsoleType | undefined => {
        const { defaultTypeId, types } = this.props;
        return (defaultTypeId ? this.getType(defaultTypeId) : undefined) ?? types[0];
    };

    private allTabNames = (): Set<string> =>
        new Set(Object.values(this.state.tabs).map((t) => t.name));

    /**
     * Open a brand-new top-level group with one terminal. Matches the
     * VSCode toolbar `+`: a new group always starts at depth 0 in the
     * list and becomes the active group/instance.
     */
    private openNewGroup = (typeId: string): void => {
        const type = this.getType(typeId);
        if (!type) return;
        const name = buildDefaultName(type, this.allTabNames());
        const tabId = genId(`tab`);
        this.setState((prev) => ({
            tabs: { ...prev.tabs, [tabId]: { id: tabId, typeId, name } },
            groups: [
                ...prev.groups,
                { id: genId(`grp`), layout: { kind: `terminal`, tabId } }
            ],
            activeTabId: tabId
        }));
    };

    /**
     * Split the terminal `tabId` inside its current group. Adds a
     * sibling slot via a new `SplitNode` whose first child is the
     * original slot and second child is the new terminal — same as
     * `createTerminal({ location: { parentTerminal: instance } })`.
     */
    private splitTerminal = (tabId: string): void => {
        const type = this.getDefaultType();
        if (!type) return;
        this.setState((prev) => {
            const group = findGroupOfTab(prev.groups, tabId);
            if (!group) return null;
            const newTabId = genId(`tab`);
            const newName = buildDefaultName(
                type,
                new Set(Object.values(prev.tabs).map((t) => t.name))
            );
            const split: SplitNode = {
                kind: `split`,
                id: genId(`split`),
                direction: `horizontal`,
                children: [
                    { kind: `terminal`, tabId },
                    { kind: `terminal`, tabId: newTabId }
                ]
            };
            const newLayout = replaceSlotInLayout(group.layout, tabId, split);
            return {
                tabs: {
                    ...prev.tabs,
                    [newTabId]: { id: newTabId, typeId: type.id, name: newName }
                },
                groups: prev.groups.map((g) =>
                    g.id === group.id ? { ...g, layout: newLayout } : g
                ),
                activeTabId: newTabId
            };
        });
    };

    private closeTerminal = (tabId: string): void => {
        this.setState((prev) => {
            const group = findGroupOfTab(prev.groups, tabId);
            if (!group) return null;
            const tabs = { ...prev.tabs };
            delete tabs[tabId];
            const newLayout = removeSlotFromLayout(group.layout, tabId);
            let groups: Group[];
            if (newLayout === null) {
                groups = prev.groups.filter((g) => g.id !== group.id);
            } else {
                groups = prev.groups.map((g) =>
                    g.id === group.id ? { ...g, layout: newLayout } : g
                );
            }
            // Pick a sensible next active terminal: prefer a sibling
            // inside the same group, fall back to the first terminal in
            // any remaining group, else null.
            let activeTabId: string | null = prev.activeTabId;
            if (activeTabId === tabId) {
                // Drop the stale id first so the fallback chain isn't
                // gated by `!activeTabId`.
                activeTabId = null;
                if (newLayout) {
                    const remaining = groupTerminals({ ...group, layout: newLayout });
                    activeTabId = remaining[remaining.length - 1]?.tabId ?? null;
                }
                if (!activeTabId && groups[0]) {
                    activeTabId = groupTerminals(groups[0])[0]?.tabId ?? null;
                }
            }
            return { tabs, groups, activeTabId };
        });
    };

    private setActiveTab = (tabId: string): void => {
        if (this.state.activeTabId === tabId) return;
        this.setState({ activeTabId: tabId });
    };

    private startRenameTab = (tabId: string): void => {
        this.setState({ renamingTabId: tabId }, () => {
            this.renameInputRef.current?.focus();
            this.renameInputRef.current?.select();
        });
    };

    private commitRename = (tabId: string, name: string): void => {
        const trimmed = name.trim();
        this.setState((prev): Pick<State, `tabs` | `renamingTabId`> => {
            const existing = prev.tabs[tabId];
            if (!existing || !trimmed || trimmed === existing.name) {
                return { tabs: prev.tabs, renamingTabId: null };
            }
            return {
                tabs: { ...prev.tabs, [tabId]: { ...existing, name: trimmed } },
                renamingTabId: null
            };
        });
    };

    private cancelRename = (): void => {
        this.setState({ renamingTabId: null });
    };

    // -----------------------------------------------------------------
    // Drag & drop: reorder within a group, move across groups.
    // -----------------------------------------------------------------

    private handleDragStart = (
        event: DragEvent<HTMLDivElement>,
        tabId: string
    ): void => {
        const payload: DragPayload = { tabId };
        this.dragPayload = payload;
        try {
            event.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
            event.dataTransfer.effectAllowed = `move`;
        } catch {
            /* jsdom + some browsers reject custom MIMEs in tests. */
        }
    };

    private handleDragEnd = (): void => {
        this.dragPayload = null;
        this.setState({ dropIndicator: null });
    };

    private handleRowDragOver = (
        event: DragEvent<HTMLDivElement>,
        overTabId: string
    ): void => {
        if (!this.dragPayload) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = `move`;
        const rect = event.currentTarget.getBoundingClientRect();
        const position: DropPosition =
            event.clientY - rect.top < rect.height / 2 ? `before` : `after`;
        const next: DropIndicator = { tabId: overTabId, position };
        const current = this.state.dropIndicator;
        if (
            !current ||
            current.tabId !== next.tabId ||
            current.position !== next.position
        ) {
            this.setState({ dropIndicator: next });
        }
    };

    private readDropPayload = (
        event: DragEvent<HTMLDivElement>
    ): DragPayload | null => {
        if (this.dragPayload) return this.dragPayload;
        try {
            const raw = event.dataTransfer.getData(DRAG_MIME);
            if (!raw) return null;
            return JSON.parse(raw) as DragPayload;
        } catch {
            return null;
        }
    };

    /**
     * Move `payload.tabId` so it sits before/after `targetTabId` in the
     * flat list. Same-group reorder folds the source into the target's
     * group's layout at the target's location; cross-group move pulls
     * the slot out of its current group (collapsing splits, dropping
     * the group if it becomes empty) and grafts it into the target's
     * group as a horizontal split sibling of the target.
     */
    private moveTab = (
        payload: DragPayload,
        targetTabId: string,
        position: DropPosition
    ): void => {
        const { tabId } = payload;
        if (tabId === targetTabId) {
            this.setState({ dropIndicator: null });
            return;
        }
        this.setState((prev): Pick<State, `groups` | `activeTabId` | `dropIndicator`> => {
            const sourceGroup = findGroupOfTab(prev.groups, tabId);
            const targetGroup = findGroupOfTab(prev.groups, targetTabId);
            if (!sourceGroup || !targetGroup) {
                return {
                    groups: prev.groups,
                    activeTabId: prev.activeTabId,
                    dropIndicator: null
                };
            }
            // Pluck the source slot out of its layout.
            const sourceWithout = removeSlotFromLayout(sourceGroup.layout, tabId);
            // Build the inserted split shape: target keeps its place,
            // source attaches as the appropriate child given the drop
            // half (top half = before = first child).
            const movedSlot: TerminalSlot = { kind: `terminal`, tabId };
            const children: [LayoutNode, LayoutNode] =
                position === `before`
                    ? [movedSlot, { kind: `terminal`, tabId: targetTabId }]
                    : [{ kind: `terminal`, tabId: targetTabId }, movedSlot];
            const wrapped: SplitNode = {
                kind: `split`,
                id: genId(`split`),
                direction: `horizontal`,
                children
            };
            // For same-group: apply the wrap against the post-pluck
            // layout so we don't lose the target slot when source and
            // target are the same layout.
            let groups: Group[];
            if (sourceGroup.id === targetGroup.id) {
                const base = sourceWithout ?? sourceGroup.layout;
                const newLayout = replaceSlotInLayout(base, targetTabId, wrapped);
                groups = prev.groups.map((g) =>
                    g.id === sourceGroup.id ? { ...g, layout: newLayout } : g
                );
            } else {
                const newTargetLayout = replaceSlotInLayout(
                    targetGroup.layout,
                    targetTabId,
                    wrapped
                );
                groups = prev.groups.flatMap((g) => {
                    if (g.id === targetGroup.id) {
                        return [{ ...g, layout: newTargetLayout }];
                    }
                    if (g.id === sourceGroup.id) {
                        return sourceWithout
                            ? [{ ...g, layout: sourceWithout }]
                            : [];
                    }
                    return [g];
                });
            }
            return {
                groups,
                activeTabId: tabId,
                dropIndicator: null
            };
        });
    };

    private handleDrop = (event: DragEvent<HTMLDivElement>): void => {
        const payload = this.readDropPayload(event);
        const indicator = this.state.dropIndicator;
        this.dragPayload = null;
        if (!payload || !indicator) {
            this.setState({ dropIndicator: null });
            return;
        }
        event.preventDefault();
        this.moveTab(payload, indicator.tabId, indicator.position);
    };

    // -----------------------------------------------------------------
    // Keyboard operability: WAI-ARIA tabs pattern with roving tabindex
    // (A11Y-63) plus a keyboard alternative to drag reordering (A11Y-64).
    // -----------------------------------------------------------------

    /** Visual (top-to-bottom) order of every tab id across all groups. */
    private orderedTabIds = (): string[] =>
        this.state.groups.flatMap((g) =>
            groupTerminals(g).map((slot) => slot.tabId)
        );

    /** The single tab that sits in the page tab-order (roving tabindex). */
    private rovingTabId = (): string | null =>
        this.state.activeTabId ?? this.orderedTabIds()[0] ?? null;

    private focusTab = (tabId: string): void => {
        const el = this.tabListRef.current?.querySelector<HTMLElement>(
            `[data-tab-id="${tabId}"]`
        );
        el?.focus();
    };

    private activateAndFocus = (tabId: string): void => {
        this.setState({ activeTabId: tabId }, () => this.focusTab(tabId));
    };

    /**
     * Reorder the focused tab one step in the flat list via keyboard —
     * the a11y-complete alternative to drag reordering (A11Y-64). Moving
     * past a group boundary moves the tab into the neighbour's group,
     * mirroring a cross-group drag.
     */
    private moveTabByKeyboard = (tabId: string, direction: -1 | 1): void => {
        const order = this.orderedTabIds();
        const idx = order.indexOf(tabId);
        const neighbourIdx = idx + direction;
        if (idx < 0 || neighbourIdx < 0 || neighbourIdx >= order.length) return;
        const targetTabId = order[neighbourIdx];
        this.moveTab(
            { tabId },
            targetTabId,
            direction === 1 ? `after` : `before`
        );
        // moveTab makes the moved tab active; restore keyboard focus to it
        // once the reordered row has re-rendered at its new position.
        requestAnimationFrame(() => this.focusTab(tabId));
    };

    private handleTabKeyDown = (
        event: ReactKeyboardEvent<HTMLDivElement>,
        tabId: string
    ): void => {
        // While renaming, the inline <Input> owns the keyboard.
        if (this.state.renamingTabId) return;
        const order = this.orderedTabIds();
        const idx = order.indexOf(tabId);
        switch (event.key) {
            case `ArrowDown`:
            case `ArrowUp`: {
                event.preventDefault();
                const direction = event.key === `ArrowDown` ? 1 : -1;
                if (event.altKey) {
                    this.moveTabByKeyboard(tabId, direction);
                } else if (order.length > 0) {
                    const next =
                        order[(idx + direction + order.length) % order.length];
                    if (next) this.activateAndFocus(next);
                }
                break;
            }
            case `Home`: {
                event.preventDefault();
                const first = order[0];
                if (first) this.activateAndFocus(first);
                break;
            }
            case `End`: {
                event.preventDefault();
                const last = order[order.length - 1];
                if (last) this.activateAndFocus(last);
                break;
            }
            case `Enter`:
            case ` `: {
                event.preventDefault();
                this.setActiveTab(tabId);
                break;
            }
            case `F2`: {
                event.preventDefault();
                this.startRenameTab(tabId);
                break;
            }
            case `Delete`: {
                event.preventDefault();
                this.closeTerminal(tabId);
                break;
            }
            default:
                break;
        }
    };

    // -----------------------------------------------------------------
    // Rendering.
    // -----------------------------------------------------------------

    /**
     * Render the split-tree *skeleton*. Terminal leaves render an empty
     * mount-point div only — the actual body is portaled into a stable
     * host that `getSlotRef` re-parents here (REACT-86). The mount-point
     * keeps the slot's positioning/activation wiring; it never owns the
     * body React subtree, so a split/close/move that rebuilds this
     * skeleton can never remount a terminal.
     */
    private renderGroupContent = (node: LayoutNode): ReactNode => {
        if (node.kind === `terminal`) {
            const tab = this.state.tabs[node.tabId];
            if (!tab) return null;
            const type = this.getType(tab.typeId);
            if (!type) return null;
            return (
                <div
                    data-console-slot={node.tabId}
                    data-active-slot={
                        this.state.activeTabId === node.tabId ? `true` : `false`
                    }
                    ref={this.getSlotRef(node.tabId)}
                    onMouseDownCapture={() => this.setActiveTab(node.tabId)}
                    className={`relative h-full min-h-0 w-full min-w-0 overflow-hidden bg-background`}
                />
            );
        }
        return (
            <ResizablePanelGroup direction={node.direction} className={`h-full w-full`}>
                <ResizablePanel defaultSize={50} minSize={10}>
                    {this.renderGroupContent(node.children[0])}
                </ResizablePanel>
                <ResizableHandle />
                <ResizablePanel defaultSize={50} minSize={10}>
                    {this.renderGroupContent(node.children[1])}
                </ResizablePanel>
            </ResizablePanelGroup>
        );
    };

    private renderTabRow = (
        tab: Tab,
        groupId: string,
        groupIndexAmongTerminals: number,
        groupTerminalsCount: number,
        isRovingTarget: boolean
    ): ReactNode => {
        const type = this.getType(tab.typeId);
        const Icon = type?.icon;
        const isActive = this.state.activeTabId === tab.id;
        const renaming = tab.id === this.state.renamingTabId;
        const indicator = this.state.dropIndicator;
        const showBefore =
            indicator?.tabId === tab.id && indicator.position === `before`;
        const showAfter =
            indicator?.tabId === tab.id && indicator.position === `after`;
        const prefix = groupPrefix(groupIndexAmongTerminals, groupTerminalsCount);
        const cmLabels = this.cmLabels();
        const order = this.orderedTabIds();
        const posInList = order.indexOf(tab.id);
        const canMoveUp = posInList > 0;
        const canMoveDown = posInList >= 0 && posInList < order.length - 1;
        return (
            <ContextMenu key={tab.id}>
                <ContextMenuTrigger asChild>
                    <div
                        role={`tab`}
                        id={tabDomId(tab.id)}
                        aria-selected={isActive}
                        aria-controls={paneDomId(groupId)}
                        // Roving tabindex (WAI-ARIA tabs): exactly one row
                        // is in the page tab order; ArrowUp/Down move focus
                        // between rows (A11Y-63).
                        tabIndex={isRovingTarget ? 0 : -1}
                        data-tab-id={tab.id}
                        data-active={isActive ? `true` : `false`}
                        draggable={!renaming}
                        onDragStart={(e) => this.handleDragStart(e, tab.id)}
                        onDragEnd={this.handleDragEnd}
                        onDragOver={(e) => this.handleRowDragOver(e, tab.id)}
                        onDrop={this.handleDrop}
                        onClick={() => this.setActiveTab(tab.id)}
                        onDoubleClick={() => this.startRenameTab(tab.id)}
                        onKeyDown={(e) => this.handleTabKeyDown(e, tab.id)}
                        className={cn(
                            // Compact 22 px row, mirrors VSCode's
                            // `.terminal-tabs-entry` layout. The
                            // `is-active` accent bar lives in the
                            // `before:` pseudo (left edge, 1 px).
                            `group/console-row relative flex h-[22px] min-w-0 cursor-pointer items-center gap-1.5 px-2 text-xs leading-[22px] text-sidebar-foreground/85 select-none`,
                            `hover:bg-sidebar-accent/40 hover:text-sidebar-foreground`,
                            `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`,
                            isActive &&
                                `bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-primary before:content-['']`
                        )}
                    >
                        {showBefore && (
                            <div
                                aria-hidden
                                data-drop-indicator={`before`}
                                className={`pointer-events-none absolute inset-x-0 -top-px h-0.5 bg-primary`}
                            />
                        )}
                        {showAfter && (
                            <div
                                aria-hidden
                                data-drop-indicator={`after`}
                                className={`pointer-events-none absolute inset-x-0 -bottom-px h-0.5 bg-primary`}
                            />
                        )}
                        {/* The group-prefix box-drawing characters come
                         * before the icon — same as VSCode, where the
                         * prefix is literally prepended to the label
                         * string. We use a fixed-width monospace span
                         * so the icon column aligns across rows. */}
                        {prefix && (
                            <span
                                aria-hidden
                                className={`shrink-0 font-mono text-sidebar-foreground/50`}
                            >
                                {prefix}
                            </span>
                        )}
                        {Icon && (
                            <Icon
                                className={`size-3.5 shrink-0 text-sidebar-foreground/60`}
                                aria-hidden
                            />
                        )}
                        {renaming ? (
                            <Input
                                ref={this.renameInputRef}
                                defaultValue={tab.name}
                                aria-label={cmLabels.renameTerminal}
                                onBlur={(e) =>
                                    this.commitRename(tab.id, e.currentTarget.value)
                                }
                                onKeyDown={(e) => {
                                    // Keep the row's roving-tabindex handler
                                    // from also acting on these keys.
                                    e.stopPropagation();
                                    if (e.key === `Enter`) {
                                        e.preventDefault();
                                        this.commitRename(
                                            tab.id,
                                            e.currentTarget.value
                                        );
                                    } else if (e.key === `Escape`) {
                                        e.preventDefault();
                                        this.cancelRename();
                                    }
                                }}
                                onClick={(e) => e.stopPropagation()}
                                // shadcn Input defaults to `text-base md:text-sm`. Pin the
                                // responsive override too (`md:text-xs`) and match the
                                // surrounding row's `leading-[22px]` so the rename input
                                // sits at exactly the same glyph size as the display span.
                                className={`h-5 flex-1 min-w-0 px-1 py-0 text-xs leading-[22px] md:text-xs`}
                            />
                        ) : (
                            <span
                                className={`min-w-0 flex-1 truncate`}
                                title={tab.name}
                            >
                                {tab.name}
                            </span>
                        )}
                        {/*
                         * Per-row action bar: hidden until the row is
                         * hovered or focus-within (matches VSCode's
                         * `.terminal-tabs-chat-entry-delete` rule, but
                         * applied to our generic action set: Split
                         * then Kill, exact order from
                         * terminalTabsList.ts#fillActionBar).
                         */}
                        {/*
                         * The action bar is always rendered (never
                         * `display:none`) and only faded via opacity, so
                         * it can receive pointer/focus and the
                         * `group-focus-within` reveal actually fires when
                         * the row is keyboard-focused (A11Y-63). The
                         * reserved width is constant regardless of
                         * hover/active state, so revealing it never
                         * resizes the row. The buttons carry
                         * `tabIndex={-1}` so they stay out of the roving
                         * tab order — keyboard users reach the same
                         * actions via Delete / F2 / the context menu.
                         */}
                        <div
                            className={`ml-auto flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/console-row:opacity-100 group-focus-within/console-row:opacity-100`}
                        >
                            <Button
                                type={`button`}
                                variant={`ghost`}
                                size={`icon-xs`}
                                tabIndex={-1}
                                aria-label={`${cmLabels.split} ${tab.name}`}
                                title={`${cmLabels.split} ${tab.name}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    this.splitTerminal(tab.id);
                                }}
                                className={`size-4 rounded-sm opacity-80 hover:opacity-100`}
                            >
                                <SplitSquareHorizontal
                                    className={`size-3`}
                                    aria-hidden
                                />
                            </Button>
                            <Button
                                type={`button`}
                                variant={`ghost`}
                                size={`icon-xs`}
                                tabIndex={-1}
                                aria-label={`${cmLabels.kill} ${tab.name}`}
                                title={`${cmLabels.kill} ${tab.name}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    this.closeTerminal(tab.id);
                                }}
                                className={`size-4 rounded-sm opacity-80 hover:opacity-100`}
                            >
                                <Trash2 className={`size-3`} aria-hidden />
                            </Button>
                        </div>
                    </div>
                </ContextMenuTrigger>
                <ContextMenuContent>
                    <ContextMenuItem
                        onSelect={() => this.startRenameTab(tab.id)}
                        className={`cursor-pointer`}
                    >
                        {cmLabels.rename}
                    </ContextMenuItem>
                    <ContextMenuItem
                        onSelect={() => this.splitTerminal(tab.id)}
                        className={`cursor-pointer`}
                    >
                        <SplitSquareHorizontal
                            className={`size-3.5`}
                            aria-hidden
                        />
                        {cmLabels.splitTerminal}
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    {/* Menu path for reordering — the pointer alternative
                     * to Alt+ArrowUp/Down for users who can't drag
                     * (A11Y-64). */}
                    <ContextMenuItem
                        disabled={!canMoveUp}
                        onSelect={() => this.moveTabByKeyboard(tab.id, -1)}
                        className={`cursor-pointer`}
                    >
                        <ChevronUp className={`size-3.5`} aria-hidden />
                        {cmLabels.moveUp}
                    </ContextMenuItem>
                    <ContextMenuItem
                        disabled={!canMoveDown}
                        onSelect={() => this.moveTabByKeyboard(tab.id, 1)}
                        className={`cursor-pointer`}
                    >
                        <ChevronDown className={`size-3.5`} aria-hidden />
                        {cmLabels.moveDown}
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem
                        onSelect={() => this.closeTerminal(tab.id)}
                        className={`cursor-pointer text-destructive focus:text-destructive`}
                    >
                        <Trash2 className={`size-3.5`} aria-hidden />
                        {cmLabels.killTerminal}
                    </ContextMenuItem>
                </ContextMenuContent>
            </ContextMenu>
        );
    };

    private renderToolbar = (): ReactNode => {
        const { types } = this.props;
        if (types.length === 0) return null;
        const defaultType = this.getDefaultType();
        if (!defaultType) return null;
        const cmLabels = this.cmLabels();
        const newLabel = cmLabels.newConsole.replace(`{label}`, defaultType.label);
        return (
            <div
                className={`flex h-8 shrink-0 items-center justify-end gap-0.5 border-b border-sidebar-border px-1.5`}
            >
                <Button
                    type={`button`}
                    size={`icon`}
                    variant={`ghost`}
                    aria-label={newLabel}
                    title={newLabel}
                    onClick={() => this.openNewGroup(defaultType.id)}
                    className={cn(`size-6`, types.length > 1 && `rounded-r-none`)}
                >
                    <Plus className={`size-3.5`} aria-hidden />
                </Button>
                {types.length > 1 && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                type={`button`}
                                size={`icon`}
                                variant={`ghost`}
                                aria-label={cmLabels.openNewConsoleOfType}
                                className={`size-6 rounded-l-none border-l border-sidebar-border/60`}
                            >
                                <ChevronDown className={`size-3`} aria-hidden />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align={`end`}>
                            {types.map((type) => {
                                const Icon = type.icon;
                                return (
                                    <DropdownMenuItem
                                        key={type.id}
                                        onClick={() => this.openNewGroup(type.id)}
                                        className={`cursor-pointer`}
                                    >
                                        {Icon && (
                                            <Icon
                                                className={`size-3.5`}
                                                aria-hidden
                                            />
                                        )}
                                        <span>{type.label}</span>
                                    </DropdownMenuItem>
                                );
                            })}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        );
    };

    private renderTabList = (): ReactNode => {
        const rovingId = this.rovingTabId();
        const cmLabels = this.cmLabels();
        return (
        <div
            ref={this.tabListRef}
            data-console-tab-list={``}
            role={`tablist`}
            aria-orientation={`vertical`}
            className={`flex h-full min-h-0 w-full min-w-0 flex-col bg-sidebar text-sidebar-foreground`}
        >
            {this.renderToolbar()}
            <div className={`flex min-h-0 flex-1 flex-col overflow-y-auto py-1`}>
                {this.state.groups.length === 0 ? (
                    <div
                        className={`flex flex-1 items-center justify-center px-3 text-xs text-sidebar-foreground/50 select-none`}
                    >
                        {cmLabels.noTerminals}
                    </div>
                ) : (
                    this.state.groups.map((group, groupIdx) => {
                        const terminals = groupTerminals(group);
                        return (
                            <div
                                key={group.id}
                                data-console-group={group.id}
                                className={cn(
                                    `flex flex-col`,
                                    groupIdx > 0 &&
                                        `mt-1 border-t border-sidebar-border/50 pt-1`
                                )}
                            >
                                {terminals.map((slot, i) => {
                                    const tab = this.state.tabs[slot.tabId];
                                    if (!tab) return null;
                                    return this.renderTabRow(
                                        tab,
                                        group.id,
                                        i,
                                        terminals.length,
                                        tab.id === rovingId
                                    );
                                })}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
        );
    };

    /**
     * Render every terminal body exactly once into its stable per-tab
     * host via a portal (REACT-86). Keyed by tab id so React reconciles
     * bodies by identity — never remounting them — no matter how the
     * layout skeleton or tab order changes underneath.
     */
    private renderTerminalBodies = (): ReactNode => {
        if (typeof document === `undefined`) return null;
        return Object.values(this.state.tabs).map((tab) => {
            const type = this.getType(tab.typeId);
            if (!type) return null;
            const host = this.getBodyHost(tab.id);
            if (!host) return null;
            // Invoke the render factory exactly once per tab lifetime and
            // reuse the cached node on every subsequent pass (REACT-87).
            let body = this.renderedBodies.get(tab.id);
            if (!this.renderedBodies.has(tab.id)) {
                body = type.render({ tabId: tab.id });
                this.renderedBodies.set(tab.id, body);
            }
            return createPortal(body, host, tab.id);
        });
    };

    private renderContentArea = (): ReactNode => {
        const { groups, activeTabId } = this.state;
        const activeGroup = activeTabId
            ? groups.find((g) => findSlotInLayout(g.layout, activeTabId) !== null)
            : groups[0];
        const activeGroupId = activeGroup?.id ?? null;
        if (groups.length === 0) {
            return (
                <div
                    className={`flex h-full w-full items-center justify-center text-xs text-muted-foreground select-none`}
                >
                    {this.cmLabels().noTerminalsOpen}
                </div>
            );
        }
        // Every group's content stays mounted; only the active one is
        // visible. This is what preserves xterm scrollback across group
        // switches.
        return (
            <div className={`relative h-full w-full`}>
                {this.renderTerminalBodies()}
                {groups.map((group) => {
                    // Associate the pane with every tab that lives in it, so
                    // AT can move from a tab to its terminal pane and back
                    // (WAI-ARIA tabs pattern). Split siblings share one pane,
                    // so `aria-labelledby` lists all their tab ids.
                    const labelledBy = groupTerminals(group)
                        .map((slot) => tabDomId(slot.tabId))
                        .join(` `);
                    return (
                        <div
                            key={group.id}
                            id={paneDomId(group.id)}
                            role={`tabpanel`}
                            aria-labelledby={labelledBy || undefined}
                            data-console-group-pane={group.id}
                            aria-hidden={group.id !== activeGroupId}
                            className={cn(
                                `absolute inset-0`,
                                group.id === activeGroupId ? `visible` : `invisible`
                            )}
                        >
                            {this.renderGroupContent(group.layout)}
                        </div>
                    );
                })}
            </div>
        );
    };

    render = (): ReactNode => {
        const tabListDefaultSize = this.props.tabListDefaultSize ?? 22;
        const tabListMinSize = this.props.tabListMinSize ?? 14;
        const tabListMaxSize = this.props.tabListMaxSize ?? 45;
        return (
            <div
                style={this.props.style}
                className={cn(
                    `ConsoleManager flex h-full w-full min-h-0 min-w-0 overflow-hidden rounded-md border border-border bg-background text-foreground`,
                    this.props.className
                )}
            >
                <ResizablePanelGroup
                    direction={`horizontal`}
                    className={`h-full w-full`}
                >
                    <ResizablePanel
                        defaultSize={100 - tabListDefaultSize}
                        minSize={30}
                    >
                        {this.renderContentArea()}
                    </ResizablePanel>
                    <ResizableHandle />
                    <ResizablePanel
                        defaultSize={tabListDefaultSize}
                        minSize={tabListMinSize}
                        maxSize={tabListMaxSize}
                    >
                        {this.renderTabList()}
                    </ResizablePanel>
                </ResizablePanelGroup>
            </div>
        );
    };
}
