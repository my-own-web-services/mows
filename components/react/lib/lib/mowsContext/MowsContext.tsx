// Auth (oidc-client-ts / react-oidc-context) and drag-and-drop (react-dnd) are
// only loaded on demand — see the `OidcAuthGate` / `DndGate` lazy chunks below.
// Apps that use neither (e.g. a magic-link app via `authAdapter`, no DnD) never
// pull these into their bundle. Only the *types* are imported statically (erased
// at build, zero runtime cost).
import type { User } from "oidc-client-ts";
import React, { Component, createContext, lazy, Suspense, type ReactNode } from "react";
import type { AuthContextProps } from "react-oidc-context";
import { defaultCodeThemes, type MowsCodeTheme } from "../codeThemes";
import { type Language, resolveLanguage, type Translation } from "../languages";
import baseEnglishTranslation from "../languages/en-US/default";
import { log } from "../logging";
import { defaultMapStyles, type MowsMapStyle } from "../mapStyles";
import { defaultThemes, loadThemeCSS, type MowsTheme } from "../themes";
import { getWebStorage, readStorageItem, removeStorageItem } from "../webStorage";
import {
    type Action,
    type ActionManagerToastStrings,
    ActionManager
} from "./ActionManager";
import { UndoStackManager } from "./UndoStackManager";
import {
    type AnyAppSettings,
    type AppSettingsContextValue,
    createAppSettingsContextValue
} from "./appSettings";
import { type DevToolsConfig } from "./devTools";
import { coreDefaultHotkeys, defineCoreActions } from "./coreActions";
import { type HotkeyConfig, HotkeyManager } from "./HotkeyManager";
import { migrateLegacySettings } from "./legacyMigration";
import { SettingsManager } from "./SettingsManager";

export interface MowsOidcConfig {
    readonly issuerUrl: string;
    readonly clientId: string;
    readonly scope?: string;
    readonly redirectPath?: string;
    readonly postLogoutRedirectUri?: string;
}

/**
 * Custom (non-OIDC) authentication for apps that bring their own auth flow
 * (e.g. magic-link cookie sessions). Pass it as `authAdapter` to
 * `<MowsProvider>` instead of `oidc`. The provider maps it onto the same
 * `auth` surface that OIDC consumers (PrimaryMenu, core sign-in/out actions)
 * already use — `authConfigured` becomes true and `auth.isAuthenticated`,
 * `auth.signinRedirect` (→ `signIn`), `auth.signoutRedirect` (→ `signOut`) and
 * `auth.user` (→ `mowsUser`) are served from the adapter. The OIDC path is
 * untouched; `oidc` takes precedence if both are given.
 *
 * The adapter is a plain (ideally memoized) value held by the consuming app;
 * re-render `<MowsProvider>` with a fresh adapter whenever auth state changes
 * so dependent UI updates.
 */
export interface MowsAuthAdapter {
    /** Whether a session is currently established. */
    readonly isAuthenticated: boolean;
    /** Start the app's sign-in flow (e.g. show the magic-link form). */
    readonly signIn: () => void | Promise<void>;
    /** End the session (e.g. clear the cookie and reload). */
    readonly signOut: () => void | Promise<void>;
    /**
     * Optional identity surfaced as `mowsUser`. App-specific; the PrimaryMenu's
     * own `user` prop drives the displayed name, so this may be omitted.
     */
    readonly user?: User | null;
}

/**
 * The slice of `react-oidc-context`'s `AuthContextProps` that MOWS components
 * actually read (PrimaryMenu + coreActions): the auth flags, the user, and the
 * two redirect actions. Narrowing to this surface lets the custom-adapter path
 * build a *fully type-checked* value instead of laundering a 5-of-17-member
 * partial through `as unknown as AuthContextProps` — the OIDC path still
 * supplies a complete `AuthContextProps`, which is structurally assignable to
 * this Pick, so both paths converge on one honest type.
 */
export type MowsAuthState = Pick<
    AuthContextProps,
    `isLoading` | `isAuthenticated` | `user` | `signinRedirect` | `signoutRedirect`
>;

/**
 * Map a {@link MowsAuthAdapter} onto the {@link MowsAuthState} surface consumed
 * internally. Every member is now checked against `AuthContextProps`'s real
 * types (no `unknown` cast), so a signature drift in any of the five is a
 * compile error rather than a silent runtime mismatch.
 */
/**
 * Honest no-auth stub served as `auth` when `MowsProvider` is mounted
 * without `oidc` or `authAdapter`. Keeps {@link MowsContextType.auth}
 * non-optional and truthful: `isAuthenticated` is `false`, and the two
 * redirect actions are logged no-ops instead of a `undefined`-access
 * TypeError. UIs still gate auth-only affordances on `authConfigured`
 * (which is `false` here); this stub only guarantees that a consumer that
 * *does* read `auth.isAuthenticated` gets `false` rather than a crash.
 */
const NO_AUTH_STATE: MowsAuthState = {
    isLoading: false,
    isAuthenticated: false,
    user: null,
    signinRedirect: async () => {
        log.warn(`signinRedirect called while no auth is configured — no-op`);
    },
    signoutRedirect: async () => {
        log.warn(`signoutRedirect called while no auth is configured — no-op`);
    }
};

const adapterToAuthContext = (adapter: MowsAuthAdapter): MowsAuthState => {
    return {
        isLoading: false,
        isAuthenticated: adapter.isAuthenticated,
        user: adapter.user ?? null,
        signinRedirect: async () => {
            await adapter.signIn();
        },
        signoutRedirect: async () => {
            await adapter.signOut();
        }
    };
};

export interface MowsCodeEditorSettings {
    readonly showWhitespace: boolean;
    readonly wrap: boolean;
    readonly showLineNumbers: boolean;
    readonly bracketPairColorization: boolean;
}

export const defaultCodeEditorSettings: MowsCodeEditorSettings = {
    showWhitespace: true,
    wrap: true,
    showLineNumbers: true,
    bracketPairColorization: true
};

export type ToastPosition =
    | `top-left`
    | `top-center`
    | `top-right`
    | `bottom-left`
    | `bottom-center`
    | `bottom-right`;

export const TOAST_POSITIONS: readonly ToastPosition[] = [
    `top-left`,
    `top-center`,
    `top-right`,
    `bottom-left`,
    `bottom-center`,
    `bottom-right`
] as const;

export interface MowsToastSettings {
    readonly position: ToastPosition;
}

export const defaultToastSettings: MowsToastSettings = {
    position: `bottom-right`
};

/**
 * Globally configurable temperature display unit. Mirrors
 * `WeatherExpandableTemperatureUnit` — declared here so MowsContext
 * stays decoupled from `components/map/*` while still publishing a
 * typed surface to consumers.
 */
export type MowsTemperatureUnit = `celsius` | `fahrenheit` | `kelvin`;

export const MOWS_TEMPERATURE_UNITS: readonly MowsTemperatureUnit[] = [
    `celsius`,
    `fahrenheit`,
    `kelvin`
] as const;

export const DEFAULT_TEMPERATURE_UNIT: MowsTemperatureUnit = `celsius`;

const readTemperatureUnitFromBlob = (
    raw: string | undefined
): MowsTemperatureUnit =>
    (MOWS_TEMPERATURE_UNITS as readonly string[]).includes(raw ?? ``)
        ? (raw as MowsTemperatureUnit)
        : DEFAULT_TEMPERATURE_UNIT;

export interface MowsContextType {
    readonly auth: MowsAuthState;
    /** True if a `MowsOidcConfig` or `authAdapter` was passed to
     * `MowsProvider`. UIs (e.g. the PrimaryMenu login entry) should hide
     * auth-only affordances when this is false — `auth` is a no-op stub in
     * that case (`isAuthenticated: false`, `signinRedirect` /
     * `signoutRedirect` log a warning and do nothing), so reading it never
     * throws. */
    readonly authConfigured: boolean;
    readonly mowsUser?: User | null;
    readonly storagePrefix: string;
    readonly setTheme: (theme: MowsTheme) => Promise<void>;
    readonly currentTheme: MowsTheme;
    readonly setLanguage: (language?: Language) => void;
    readonly t: Translation;
    readonly currentLanguage?: Language;
    readonly themes: MowsTheme[];
    readonly languages: Language[];
    readonly actionManager: ActionManager;
    readonly hotkeyManager: HotkeyManager;
    readonly currentlyOpenModal?: string;
    readonly changeActiveModal: (modalType?: string) => void;
    readonly codeThemes: MowsCodeTheme[];
    readonly currentCodeTheme: MowsCodeTheme;
    readonly setCodeTheme: (theme: MowsCodeTheme) => void;
    readonly codeEditorSettings: MowsCodeEditorSettings;
    readonly setCodeEditorSettings: (settings: Partial<MowsCodeEditorSettings>) => void;
    readonly toastSettings: MowsToastSettings;
    readonly setToastSettings: (settings: Partial<MowsToastSettings>) => void;
    readonly mapStyles: MowsMapStyle[];
    readonly currentMapStyle: MowsMapStyle;
    readonly setMapStyle: (style: MowsMapStyle) => void;
    /** Globally selected temperature display unit. Read by components
     * that render temperatures (e.g. `<WeatherExpandable>`); flip via
     * `setTemperatureUnit` (also surfaced as a row in `SettingsPanel`).
     * The string union mirrors `WeatherExpandableTemperatureUnit`; we
     * declare it locally to keep MowsContext free of a downstream
     * import. */
    readonly currentTemperatureUnit: MowsTemperatureUnit;
    readonly setTemperatureUnit: (unit: MowsTemperatureUnit) => void;
    /** Unified settings system (single localStorage blob). Exposed so
     * advanced consumers can read/replace the entire blob (JSON
     * export/import tab in SettingsPanel) and so app-settings hooks
     * have a backdoor to the manager when they need it. Day-to-day
     * settings reads should go through the dedicated `current*` /
     * `set*` accessors above. */
    readonly settingsManager: SettingsManager;
    /** App-settings registry handles, populated when MowsProvider was
     * mounted with an `appSettings` prop. `registered` is null when no
     * app schema was registered. */
    readonly appSettings: AppSettingsContextValue;
    /** Developer-tools config passed to `<MowsProvider devTools={…}>`.
     * Read by `<DevToolsPanel>` (mounted under `CoreModalTypes.devTools`)
     * to render the registered tasks + API tests. `null` when no config
     * was passed. */
    readonly devTools: DevToolsConfig | null;
}

export interface MowsClientManagerProps {
    readonly children: ReactNode;
    readonly storagePrefix: string;
    readonly themes: MowsTheme[];
    readonly languages: Language[];
    readonly initialTranslation: Translation;
    readonly extraActions: Action[];
    readonly extraDefaultHotkeys: HotkeyConfig;
    readonly defaultThemeId: string;
    readonly codeThemes: MowsCodeTheme[];
    readonly defaultCodeThemeId: string;
    readonly mapStyles: MowsMapStyle[];
    readonly defaultMapStyleId: string;
    readonly auth?: MowsAuthState;
    readonly authConfigured: boolean;
    readonly appSettings: AnyAppSettings | null;
    readonly devTools: DevToolsConfig | null;
    readonly globalHotkeys: boolean;
}

interface MowsClientManagerState {
    readonly currentTheme: MowsTheme;
    readonly currentTranslation: Translation;
    readonly currentLanguage?: Language;
    readonly currentlyOpenModal?: string;
    readonly currentCodeTheme: MowsCodeTheme;
    readonly codeEditorSettings: MowsCodeEditorSettings;
    readonly toastSettings: MowsToastSettings;
    readonly currentMapStyle: MowsMapStyle;
    readonly currentTemperatureUnit: MowsTemperatureUnit;
    /** Held in state (not as an instance field) so a prop-driven
     * recompute schedules a normal render via setState instead of
     * `forceUpdate`. The reference identity changes only when
     * `props.appSettings` or `this.settingsManager` change. */
    readonly appSettingsContext: AppSettingsContextValue;
}

/** Auth helper key suffix — intentionally NOT inside the unified
 * settings blob. The value is transient (lives at most one OIDC
 * round-trip) and is cleared on resume; mixing it into the blob would
 * tempt callers to surface it in the settings UI. */
const POST_LOGIN_REDIRECT_PATH_SUFFIX = `_post_login_redirect_path`;

/**
 * Adapt the `Translation.actionHistory` block to the
 * `ActionManagerToastStrings` shape ActionManager consumes. Kept here so
 * ActionManager stays decoupled from the React `Translation` interface;
 * the wiring direction is `Translation → ActionManager`, never the
 * reverse.
 */
const buildActionManagerToastStrings = (
    translation: Translation | undefined
): ActionManagerToastStrings => ({
    undoFailed:
        translation?.actionHistory?.undoFailed ?? `Could not undo: {error}`,
    undoNoHandler:
        translation?.actionHistory?.undoNoHandler ?? `Cannot undo: action not available`,
    undoDropped:
        translation?.actionHistory?.undoDropped ??
        `Could not undo after {n} attempts; entry removed`,
    auditPersistenceDisabled:
        translation?.actionHistory?.auditPersistenceDisabled ??
        `Action history will not persist for this session due to storage quota`
});

const readCodeEditorFromBlob = (
    raw: Record<string, unknown> | undefined
): MowsCodeEditorSettings => {
    if (!raw) return defaultCodeEditorSettings;
    return {
        showWhitespace:
            typeof raw.showWhitespace === `boolean`
                ? raw.showWhitespace
                : defaultCodeEditorSettings.showWhitespace,
        wrap: typeof raw.wrap === `boolean` ? raw.wrap : defaultCodeEditorSettings.wrap,
        showLineNumbers:
            typeof raw.showLineNumbers === `boolean`
                ? raw.showLineNumbers
                : defaultCodeEditorSettings.showLineNumbers,
        bracketPairColorization:
            typeof raw.bracketPairColorization === `boolean`
                ? raw.bracketPairColorization
                : defaultCodeEditorSettings.bracketPairColorization
    };
};

/** Field-wise equality for the four code-editor toggles. Used by
 * `syncStateFromBlob` to avoid a redundant setState (and app-wide re-render)
 * when a blob write left the code-editor settings unchanged. */
const codeEditorSettingsEqual = (
    a: MowsCodeEditorSettings,
    b: MowsCodeEditorSettings
): boolean =>
    a.showWhitespace === b.showWhitespace &&
    a.wrap === b.wrap &&
    a.showLineNumbers === b.showLineNumbers &&
    a.bracketPairColorization === b.bracketPairColorization;

const readToastFromBlob = (
    raw: Record<string, unknown> | undefined
): MowsToastSettings => {
    if (!raw) return defaultToastSettings;
    const position = raw.position;
    if (
        typeof position === `string` &&
        (TOAST_POSITIONS as readonly string[]).includes(position)
    ) {
        return { position: position as ToastPosition };
    }
    return defaultToastSettings;
};

/**
 * Reflect the active language onto the document element so assistive tech,
 * CSS `:lang()`, hyphenation and the browser's spellcheck/translate
 * heuristics all operate on the right locale — and so RTL locales register
 * their direction. Applied synchronously (independent of the async
 * translation import) so the latest pick always wins.
 */
const applyDocumentLanguage = (language: Language): void => {
    if (typeof document === `undefined`) return;
    const root = document.documentElement;
    root.lang = language.code;
    root.dir = language.dir ?? `ltr`;
};

const applyThemeClassSynchronously = (theme: MowsTheme) => {
    if (typeof document === `undefined`) return;
    const root = document.documentElement;

    root.classList.forEach((cls) => {
        if (cls.startsWith(`theme-`)) root.classList.remove(cls);
    });

    if (theme.id === `system`) {
        const systemTheme = window.matchMedia(`(prefers-color-scheme: dark)`).matches
            ? `dark`
            : `light`;
        root.classList.add(`theme-${systemTheme}`);
        return;
    }

    root.classList.add(`theme-${theme.id}`);
};

export class MowsClientManagerBase extends Component<
    MowsClientManagerProps,
    MowsClientManagerState
> {
    /** Exposed publicly so the built-in undo / redo / history actions in
     * `coreActions.ts` can delegate to the manager without needing to
     * receive it as a separate constructor arg. */
    actionManager: ActionManager;
    private hotkeyManager: HotkeyManager;
    /** Exposed publicly for the same reason as `actionManager` — the
     * REPLACE_SETTINGS_BLOB core action needs to read + write the blob. */
    settingsManager: SettingsManager;
    private undoStackManager: UndoStackManager;
    private postLoginRedirectKey: string;
    private unsubscribeSettings: (() => void) | null = null;
    // Guards `setState` calls that resume after an `await` (theme CSS load,
    // lazy translation import). If the provider unmounts mid-flight, the
    // resolution must drop on the floor rather than set state on a dead tree.
    //
    // A generation counter, deliberately NOT a boolean: React StrictMode (dev
    // builds) mounts a class component, unmounts it and mounts it AGAIN on the
    // SAME instance (cDM -> cWU -> cDM). A boolean flipped in
    // componentWillUnmount stays true through that second mount, so every
    // later `setLanguage` / `setTheme` silently dropped its result — the
    // translation bundle never swapped and the choice was never persisted,
    // while `<html lang>` (set before the await) claimed otherwise. Each call
    // captures the generation before its `await` and applies only if no
    // unmount happened in between; a remount bumps nothing, so calls issued
    // after it apply again.
    private mountGeneration = 0;
    /** OS colour-scheme media query + its bound listener, live only while the
     * provider is mounted. When the active theme is `system`, an OS switch
     * (dusk/dawn auto dark mode) must re-apply the resolved theme class at
     * runtime — reading `matchMedia(...).matches` once at mount would leave a
     * stale theme until the next reload. */
    private systemThemeMediaQuery?: MediaQueryList;
    private systemThemeChangeHandler?: (event: MediaQueryListEvent) => void;
    /** Tracks the most-recently-requested language code so an older
     * `import()` resolving late doesn't overwrite the newer choice
     * (rapid double-click on the language picker). */
    private pendingLanguageCode: string | null = null;

    constructor(props: MowsClientManagerProps) {
        super(props);
        this.postLoginRedirectKey = `${props.storagePrefix}${POST_LOGIN_REDIRECT_PATH_SUFFIX}`;

        // Run the legacy-key migration BEFORE constructing SettingsManager
        // — if the old keys exist and the new key doesn't, we pre-seed
        // the manager so its first persistence pass writes the unified
        // blob in the same tick (no half-migrated state on disk).
        //
        // `getWebStorage` instead of `typeof localStorage`: with site data
        // blocked, even `typeof localStorage` throws `SecurityError`, and a
        // throw here left the whole provider tree unrendered. Without storage
        // there is nothing to migrate and SettingsManager runs in memory.
        const localStore = getWebStorage(`localStorage`);
        const migration = localStore
            ? migrateLegacySettings(props.storagePrefix, localStore)
            : { migrated: false };
        this.settingsManager = new SettingsManager({
            storagePrefix: props.storagePrefix,
            initialBlob: migration.blob
        });

        const initialTheme = pickThemeFromBlob(
            this.settingsManager,
            props.themes,
            props.defaultThemeId
        );

        // Apply the theme class synchronously before React paints, so we don't
        // flash the default :root tokens (white surfaces on dark themes, etc.)
        // before componentDidMount fires.
        applyThemeClassSynchronously(initialTheme);

        const initialCodeTheme = pickById(
            props.codeThemes,
            this.settingsManager.getCore(`codeTheme`),
            props.defaultCodeThemeId
        );
        const initialMapStyle = pickById(
            props.mapStyles,
            this.settingsManager.getCore(`mapStyle`),
            props.defaultMapStyleId
        );

        this.undoStackManager = new UndoStackManager({ storagePrefix: props.storagePrefix });
        this.actionManager = new ActionManager({
            recentActionsSlot: this.settingsManager.deviceSlotAdapter(`recentActions`),
            maxRecentActions: 5,
            // Strict slot: let quota errors reach ActionManager so its
            // documented recovery (evict oldest half → retry → disable +
            // toast) actually fires instead of SettingsManager silently
            // degrading the whole blob to memory-only.
            auditLogSlot: this.settingsManager.deviceSlotAdapter(`auditLog`, {
                throwOnPersistError: true
            }),
            historyConfigSlot: this.settingsManager.deviceSlotAdapter(`actionHistory`),
            undoStackManager: this.undoStackManager,
            toastStrings: () => buildActionManagerToastStrings(this.state.currentTranslation)
        });
        this.hotkeyManager = new HotkeyManager(this.actionManager, {
            configSlot: this.settingsManager.deviceSlotAdapter(`hotkeyConfig`),
            defaultHotkeys: { ...coreDefaultHotkeys, ...props.extraDefaultHotkeys },
            globalListener: props.globalHotkeys
        });

        this.state = {
            currentTheme: initialTheme,
            currentTranslation: props.initialTranslation,
            currentLanguage: resolveLanguage(
                props.languages,
                this.settingsManager.getCore(`language`)
            ),
            currentCodeTheme: initialCodeTheme,
            codeEditorSettings: readCodeEditorFromBlob(
                this.settingsManager.getCore(`codeEditor`)
            ),
            toastSettings: readToastFromBlob(this.settingsManager.getCore(`toast`)),
            currentMapStyle: initialMapStyle,
            currentTemperatureUnit: readTemperatureUnitFromBlob(
                this.settingsManager.getCore(`temperatureUnit`)
            ),
            appSettingsContext: createAppSettingsContextValue(
                this.settingsManager,
                props.appSettings
            )
        };
    }

    componentDidMount = () => {
        const coreActions = defineCoreActions(this, this.postLoginRedirectKey);
        this.actionManager.defineMultipleActions([...coreActions, ...this.props.extraActions]);

        this.setTheme(this.state.currentTheme);
        this.setLanguage(this.state.currentLanguage);

        // Attach the global hotkey listener here (not in the HotkeyManager
        // constructor) so React StrictMode's double-construction can't
        // double-register it. Idempotent + torn down in componentWillUnmount.
        this.hotkeyManager.attach();
        // Same for the cross-tab `storage` listener: StrictMode's
        // mount → unmount → mount on this very instance ran `destroy()` in
        // between, and without this the second mount would never hear
        // another tab again.
        this.settingsManager.attach();

        // Keep the `system` theme live: when the OS flips light/dark at
        // runtime, re-resolve and re-apply the theme class. Only acts while the
        // active theme id is `system`; explicit themes ignore OS changes.
        if (typeof window !== `undefined` && typeof window.matchMedia === `function`) {
            this.systemThemeMediaQuery = window.matchMedia(`(prefers-color-scheme: dark)`);
            this.systemThemeChangeHandler = () => {
                if (this.state.currentTheme.id === `system`) {
                    applyThemeClassSynchronously(this.state.currentTheme);
                }
            };
            this.systemThemeMediaQuery.addEventListener(`change`, this.systemThemeChangeHandler);
        }

        // Subscribe to wholesale blob replacements (JSON import tab in
        // SettingsPanel) so the in-state derived values (theme,
        // language, …) refresh when a paste happens.
        this.unsubscribeSettings = this.settingsManager.subscribe(`*`, this.syncStateFromBlob);
    };

    componentDidUpdate = (prevProps: MowsClientManagerProps) => {
        const { auth } = this.props;
        const prevAuth = prevProps.auth;

        if (auth?.user !== prevAuth?.user) {
            this.restoreRedirectPath();
        }

        if (this.props.appSettings !== prevProps.appSettings) {
            // Rebind the typed-hook surface to the new schema. React
            // schedules a normal render from setState — no forceUpdate
            // bypass, no batching surprises.
            this.setState({
                appSettingsContext: createAppSettingsContextValue(
                    this.settingsManager,
                    this.props.appSettings
                )
            });
        }
    };

    componentWillUnmount = () => {
        this.mountGeneration += 1;
        this.unsubscribeSettings?.();
        this.unsubscribeSettings = null;
        if (this.systemThemeMediaQuery && this.systemThemeChangeHandler) {
            this.systemThemeMediaQuery.removeEventListener(
                `change`,
                this.systemThemeChangeHandler
            );
        }
        this.systemThemeMediaQuery = undefined;
        this.systemThemeChangeHandler = undefined;
        this.hotkeyManager.destroy();
        this.settingsManager.destroy();
    };

    // PERF NOTE: MowsContext is a single monolithic context value rebuilt as a
    // fresh object literal in render() (see `render`), and `static contextType`
    // permits only one context per class consumer with no slice/selector
    // mechanism. Consequently ANY setState here — including opening/closing a
    // modal via `changeActiveModal` — changes the context value identity and
    // re-renders EVERY `useMows` / `contextType` consumer in the tree (Monaco
    // editors, maps, terminals), not just the modal host. This is a known
    // trade-off of the class-first, single-context design; splitting modal
    // state (and translation) into separate contexts would remove the churn but
    // is a larger refactor. Keep frequently-flipped, broadly-consumed state out
    // of this object where practical.
    changeActiveModal = (modalType?: string) => {
        log.debug(`Changing active modal to:`, modalType);
        this.setState({ currentlyOpenModal: modalType });
    };

    restoreRedirectPath = () => {
        const redirectPath = readStorageItem(`localStorage`, this.postLoginRedirectKey);
        log.info(`Restoring redirect path:`, redirectPath);
        if (redirectPath) {
            removeStorageItem(`localStorage`, this.postLoginRedirectKey);
            window.history.replaceState({}, document.title, redirectPath);
        }
    };

    /**
     * Re-derive in-state values from the unified blob — invoked when
     * the JSON import tab replaces the whole blob. We don't subscribe
     * per-slice because the JSON tab is the only writer that bypasses
     * `set*` methods; individual `set*` calls already update state in
     * the same tick (avoiding an extra rerender from the subscriber).
     */
    private syncStateFromBlob = () => {
        const codeThemeId = this.settingsManager.getCore(`codeTheme`);
        const mapStyleId = this.settingsManager.getCore(`mapStyle`);
        const languageCode = this.settingsManager.getCore(`language`);

        const nextTheme = pickThemeFromBlob(
            this.settingsManager,
            this.props.themes,
            this.props.defaultThemeId
        );
        const nextCodeTheme = pickById(
            this.props.codeThemes,
            codeThemeId,
            this.props.defaultCodeThemeId
        );
        const nextMapStyle = pickById(
            this.props.mapStyles,
            mapStyleId,
            this.props.defaultMapStyleId
        );
        const nextCodeEditor = readCodeEditorFromBlob(
            this.settingsManager.getCore(`codeEditor`)
        );
        const nextToast = readToastFromBlob(this.settingsManager.getCore(`toast`));
        const nextTemperatureUnit = readTemperatureUnitFromBlob(
            this.settingsManager.getCore(`temperatureUnit`)
        );

        // Bail when no core-derived value actually changed. `syncStateFromBlob`
        // is subscribed to the `*` bucket, which SettingsManager.notify() fires
        // on EVERY write — including `device.auditLog` appends on every action
        // dispatch and hotkey / recent-action saves. Those never touch a
        // core-derived value, so without this guard each dispatch would rebuild
        // the whole context value (fresh object identities) and re-render every
        // consumer in the app (Monaco editors, maps, terminals). Deep-compare
        // the derived slices and only setState / re-apply the theme when one
        // genuinely moved.
        const s = this.state;
        const themeChanged = nextTheme.id !== s.currentTheme.id;
        const anyChanged =
            themeChanged ||
            nextCodeTheme.id !== s.currentCodeTheme.id ||
            nextMapStyle.id !== s.currentMapStyle.id ||
            nextTemperatureUnit !== s.currentTemperatureUnit ||
            !codeEditorSettingsEqual(nextCodeEditor, s.codeEditorSettings) ||
            nextToast.position !== s.toastSettings.position;

        if (anyChanged) {
            this.setState({
                currentTheme: nextTheme,
                currentCodeTheme: nextCodeTheme,
                currentMapStyle: nextMapStyle,
                codeEditorSettings: nextCodeEditor,
                toastSettings: nextToast,
                currentTemperatureUnit: nextTemperatureUnit
            });
        }

        // Re-apply the theme class only when the resolved theme id changed. A
        // `system` theme reacting to a live OS light/dark flip is handled by
        // the matchMedia listener in componentDidMount, not by this path.
        if (themeChanged) {
            applyThemeClassSynchronously(nextTheme);
        }

        const nextLanguage = resolveLanguage(this.props.languages, languageCode);
        if (nextLanguage.code !== this.state.currentLanguage?.code) {
            this.setLanguage(nextLanguage);
        }
    };

    setTheme = async (theme: MowsTheme) => {
        const root = window.document.documentElement;

        root.classList.forEach((cls) => {
            if (cls.startsWith(`theme-`)) {
                root.classList.remove(cls);
            }
        });

        this.settingsManager.setCore(`theme`, theme.id);

        if (theme.id === `system`) {
            const systemTheme = window.matchMedia(`(prefers-color-scheme: dark)`).matches
                ? `dark`
                : `light`;

            root.classList.add(`theme-${systemTheme}`);
            this.setState({ currentTheme: theme });

            return;
        }

        root.classList.add(`theme-${theme.id}`);
        const generation = this.mountGeneration;
        if (theme.url) await loadThemeCSS(theme.url);
        if (generation !== this.mountGeneration) return;
        this.setState({ currentTheme: theme });
    };

    setCodeTheme = (theme: MowsCodeTheme) => {
        this.settingsManager.setCore(`codeTheme`, theme.id);
        this.setState({ currentCodeTheme: theme });
    };

    setMapStyle = (style: MowsMapStyle) => {
        this.settingsManager.setCore(`mapStyle`, style.id);
        this.setState({ currentMapStyle: style });
    };

    setTemperatureUnit = (unit: MowsTemperatureUnit) => {
        if (!(MOWS_TEMPERATURE_UNITS as readonly string[]).includes(unit)) {
            log.warn(`Ignoring invalid temperature unit`, unit);
            return;
        }
        this.settingsManager.setCore(`temperatureUnit`, unit);
        this.setState({ currentTemperatureUnit: unit });
    };

    setCodeEditorSettings = (partial: Partial<MowsCodeEditorSettings>) => {
        const next = { ...this.state.codeEditorSettings, ...partial };
        this.settingsManager.setCore(`codeEditor`, next as Record<string, unknown>);
        this.setState({ codeEditorSettings: next });
    };

    setToastSettings = (partial: Partial<MowsToastSettings>) => {
        const next = { ...this.state.toastSettings, ...partial };
        if (!TOAST_POSITIONS.includes(next.position)) {
            log.warn(`Ignoring invalid toast position`, partial);
            return;
        }
        this.settingsManager.setCore(`toast`, next as Record<string, unknown>);
        this.setState({ toastSettings: next });
    };

    setLanguage = async (languageToSet?: Language) => {
        if (!languageToSet) {
            log.error(`No language provided`);
            return;
        }
        this.pendingLanguageCode = languageToSet.code;
        this.setState({ currentLanguage: languageToSet });

        // Reflect onto <html lang/dir> immediately — this is derived purely
        // from the chosen language, not the (async) translation bundle, so
        // the newest synchronous call wins even if imports resolve later.
        applyDocumentLanguage(languageToSet);

        const generation = this.mountGeneration;
        const translation = await languageToSet.import();

        // If the user picked a different language while our import()
        // was in flight, the newer pick already won — drop this
        // resolution on the floor so we don't apply stale strings.
        if (this.pendingLanguageCode !== languageToSet.code) return;
        // Likewise, if the provider unmounted mid-import, don't set state.
        if (generation !== this.mountGeneration) return;

        this.settingsManager.setCore(`language`, languageToSet.code);
        this.setState({ currentTranslation: translation.default });
    };

    render = () => {
        const {
            children,
            auth,
            authConfigured,
            storagePrefix,
            themes,
            languages,
            codeThemes,
            mapStyles
        } = this.props;
        const {
            currentTheme,
            currentCodeTheme,
            codeEditorSettings,
            toastSettings,
            currentMapStyle,
            currentTemperatureUnit
        } = this.state;

        const contextValue: MowsContextType = {
            auth: auth ?? NO_AUTH_STATE,
            authConfigured,
            mowsUser: auth?.user,
            storagePrefix,
            setTheme: this.setTheme,
            currentTheme,
            t: this.state.currentTranslation,
            setLanguage: this.setLanguage,
            currentLanguage: this.state.currentLanguage,
            themes,
            languages,
            actionManager: this.actionManager,
            hotkeyManager: this.hotkeyManager,
            currentlyOpenModal: this.state.currentlyOpenModal,
            changeActiveModal: this.changeActiveModal,
            codeThemes,
            currentCodeTheme,
            setCodeTheme: this.setCodeTheme,
            codeEditorSettings,
            setCodeEditorSettings: this.setCodeEditorSettings,
            toastSettings,
            setToastSettings: this.setToastSettings,
            mapStyles,
            currentMapStyle,
            setMapStyle: this.setMapStyle,
            currentTemperatureUnit,
            setTemperatureUnit: this.setTemperatureUnit,
            settingsManager: this.settingsManager,
            appSettings: this.state.appSettingsContext,
            devTools: this.props.devTools
        };

        return <MowsContext.Provider value={contextValue}>{children}</MowsContext.Provider>;
    };
}

const pickThemeFromBlob = (
    settingsManager: SettingsManager,
    themes: MowsTheme[],
    defaultThemeId: string
): MowsTheme => {
    const stored = settingsManager.getCore(`theme`);
    return (
        themes.find((theme) => theme.id === stored) ||
        themes.find((theme) => theme.id === defaultThemeId) ||
        themes[0]
    );
};

const pickById = <T extends { id: string }>(
    list: T[],
    storedId: string | undefined,
    defaultId: string
): T => {
    return (
        list.find((item) => item.id === storedId) ||
        list.find((item) => item.id === defaultId) ||
        list[0]
    );
};

export const MowsContext = createContext<MowsContextType | undefined>(undefined);

export const withMows = <P extends { mows: MowsContextType }>(
    WrappedComponent: React.ComponentType<P>
): React.ComponentType<Omit<P, `mows`>> => {
    return class extends Component<Omit<P, `mows`>> {
        static contextType = MowsContext;
        declare context: React.ContextType<typeof MowsContext>;

        render = () => {
            if (this.context === undefined) {
                throw new Error(`withMows must be used within a MowsProvider`);
            }
            const props = { ...this.props, mows: this.context } as unknown as P;
            return <WrappedComponent {...props} />;
        };
    };
};

export const useMows = (): MowsContextType => {
    const context = React.useContext(MowsContext);
    if (context === undefined) {
        throw new Error(`useMows must be used within a MowsProvider`);
    }
    return context;
};

// Lazy chunks: the OIDC auth wiring (react-oidc-context + oidc-client-ts) and
// the drag-and-drop provider (react-dnd). They are only fetched when actually
// rendered — `oidc` configured, resp. `dnd` not disabled — so non-OIDC / non-DnD
// apps never download them.
const OidcAuthGate = lazy(() => import(`./OidcAuthGate`));
const DndGate = lazy(() => import(`./DndGate`));

export const baseLanguages: Language[] = [
    {
        code: `en-US`,
        originalName: `English (US)`,
        englishName: `English (US)`,
        emoji: `🇺🇸`,
        import: () => import(`../languages/en-US/default`).then((m) => ({ default: m.default as Translation }))
    },
    {
        code: `de`,
        originalName: `Deutsch`,
        englishName: `German`,
        emoji: `🇩🇪`,
        import: () => import(`../languages/de/default`).then((m) => ({ default: m.default as Translation }))
    }
];

interface MowsProviderProps {
    readonly children: ReactNode;
    readonly storagePrefix: string;
    /** OIDC config. Omit to mount without auth — the PrimaryMenu and other
     * components will hide login affordances. Useful for apps that sit behind
     * a separate auth proxy or use a bearer-token-only API. */
    readonly oidc?: MowsOidcConfig;
    /** Custom (non-OIDC) authentication adapter — e.g. a magic-link cookie
     * session. Mutually alternative to `oidc` (if both are set, `oidc` wins).
     * Makes `authConfigured` true and feeds the same `auth` surface OIDC uses.
     * See {@link MowsAuthAdapter}. */
    readonly authAdapter?: MowsAuthAdapter;
    /** Attach MOWS' app-wide hotkey listener (command palette, undo/redo).
     * Default true. Set false when embedding MOWS in a focused app that must
     * keep native `mod+z` etc. in its own inputs (e.g. a chat composer). */
    readonly globalHotkeys?: boolean;
    /** Wrap the tree in react-dnd's `DndProvider` (default true; lazily loaded).
     * Set false for apps that use no MOWS drag-and-drop component — then
     * `react-dnd` is never fetched. */
    readonly dnd?: boolean;
    readonly themes?: MowsTheme[];
    readonly languages?: Language[];
    readonly initialTranslation?: Translation;
    readonly defaultThemeId?: string;
    readonly codeThemes?: MowsCodeTheme[];
    readonly defaultCodeThemeId?: string;
    readonly mapStyles?: MowsMapStyle[];
    readonly defaultMapStyleId?: string;
    readonly extraActions?: Action[];
    readonly extraDefaultHotkeys?: HotkeyConfig;
    readonly onSigninCallback?: (user: User | void) => void;
    /**
     * Optional consumer-app settings schema. Build it via
     * `defineAppSettings({ appKey, schema })`. When set, the schema's
     * fields are persisted into the unified settings blob under
     * `app.<appKey>.*` and become available via `useAppSetting`. The
     * built-in `<SettingsPanel>` auto-renders one section per
     * registered field. See the SettingsSystem guide for the full
     * pattern.
     *
     * IMPORTANT: pass a stable reference (a module-level constant
     * returned by `defineAppSettings`). Swapping the schema at runtime
     * works (the typed-hook surface re-binds) but writes already
     * stored under the OLD `appKey` are not migrated; if the new
     * schema changes `appKey`, those values become orphaned in the
     * blob. Don't mutate the schema either — `defineAppSettings`
     * returns the object verbatim.
     */
    readonly appSettings?: AnyAppSettings;
    /**
     * Optional developer-tools registration. Provide `tasks` and/or
     * `apiTests` — arrays of `{ id, name, description?, run }` runnables —
     * and the built-in `<DevToolsPanel>` (opened via
     * `CoreActionIds.OPEN_DEV_TOOLS`, mounted by `<ModalHandler>` under
     * `CoreModalTypes.devTools`) renders each with a Run button and a live
     * idle/running/success/error status badge, plus a search field and a
     * "Run All" affordance per section.
     *
     * Each runnable's `name` / `description` are developer-facing strings
     * and are deliberately NOT run through the `Translation` system — like
     * action ids, they are authored for the app's own debugging surface,
     * not localized user-facing copy. See {@link DevToolsConfig}.
     */
    readonly devTools?: DevToolsConfig;
}

export class MowsProvider extends Component<MowsProviderProps> {
    onSigninCallback = (user: User | void): void => {
        if (this.props.onSigninCallback) {
            this.props.onSigninCallback(user);
            return;
        }
        const storageKey = `${this.props.storagePrefix}${POST_LOGIN_REDIRECT_PATH_SUFFIX}`;
        const redirectUri = readStorageItem(`localStorage`, storageKey);
        if (redirectUri) {
            removeStorageItem(`localStorage`, storageKey);
            window.history.replaceState({}, document.title, redirectUri);
        }
    };

    render = () => {
        const {
            children,
            storagePrefix,
            oidc,
            authAdapter,
            themes = defaultThemes,
            languages = baseLanguages,
            initialTranslation = baseEnglishTranslation as Translation,
            defaultThemeId = `system`,
            codeThemes = defaultCodeThemes,
            defaultCodeThemeId = `one-dark-nx`,
            mapStyles = defaultMapStyles,
            defaultMapStyleId = `openfreemap-liberty`,
            extraActions = [],
            extraDefaultHotkeys = {},
            globalHotkeys = true,
            dnd = true
        } = this.props;

        const managerCommonProps = {
            storagePrefix,
            themes,
            languages,
            initialTranslation,
            defaultThemeId,
            codeThemes,
            defaultCodeThemeId,
            mapStyles,
            defaultMapStyleId,
            extraActions,
            extraDefaultHotkeys,
            // OIDC or a custom adapter both count as "auth configured".
            authConfigured: !!oidc || !!authAdapter,
            appSettings: this.props.appSettings ?? null,
            devTools: this.props.devTools ?? null,
            globalHotkeys
        } as const;

        // 1) Auth layer. OIDC → lazy `OidcAuthGate` (pulls react-oidc-context +
        //    oidc-client-ts only here). Custom adapter / none → the manager
        //    directly, no auth deps.
        let tree: ReactNode;
        if (oidc) {
            tree = (
                <Suspense fallback={null}>
                    <OidcAuthGate
                        oidc={oidc}
                        managerProps={managerCommonProps}
                        onSigninCallback={this.onSigninCallback}
                    >
                        {children}
                    </OidcAuthGate>
                </Suspense>
            );
        } else if (authAdapter) {
            tree = (
                <MowsClientManagerBase {...managerCommonProps} auth={adapterToAuthContext(authAdapter)}>
                    {children}
                </MowsClientManagerBase>
            );
        } else {
            // No auth — PrimaryMenu and friends consult `authConfigured` to hide
            // login affordances.
            tree = (
                <MowsClientManagerBase {...managerCommonProps}>{children}</MowsClientManagerBase>
            );
        }

        // 2) Optional drag-and-drop layer (lazy `DndGate`, react-dnd loaded only
        //    here). Independent React context, so the relative order vs. the auth
        //    layer doesn't matter.
        if (!dnd) return tree;
        return (
            <Suspense fallback={null}>
                <DndGate>{tree}</DndGate>
            </Suspense>
        );
    };
}
