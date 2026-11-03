import React from "react";
import { log } from "../logging";
import { getWebStorageOrMemory } from "../webStorage";
import { ActionManager } from "./ActionManager";

/**
 * Returns true when the user is on a Mac-style platform (Mac, iPhone, iPad).
 * Used to map the `mod` hotkey token to Cmd on Mac and Ctrl elsewhere.
 */
export const isMacPlatform = (): boolean => {
    if (typeof navigator === `undefined`) return false;
    const platformProbe = `${navigator.platform || ``} ${navigator.userAgent || ``}`;
    return /Mac|iPhone|iPad|iPod/.test(platformProbe);
};

/** True when the event originates from a text-editable element, so global
 * hotkeys should stand down and leave native editing (undo/redo/select) alone. */
const isEditableTarget = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    if (!el || typeof el.tagName !== `string`) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === `input` || tag === `textarea` || tag === `select`) return true;
    return el.isContentEditable === true;
};

export interface HotkeyConfig {
    [actionId: string]: {
        keyCombinations?: string[];
        /**
         * Darf diese Kombination auch greifen, waehrend der Cursor in einem
         * Eingabefeld steht?
         *
         * Standard ist `false`, und das ist richtig so: `mod+z` in einem
         * Textfeld muss das native Rueckgaengig bleiben, nicht das der App.
         *
         * Fuer App-Steuerung gilt das Gegenteil. Eine Befehlspalette, die sich
         * beim Tippen NICHT oeffnet, ist praktisch tot — genau dann sucht man
         * ja einen Befehl. Jede vergleichbare Anwendung (VS Code, Slack,
         * Linear) oeffnet sie auch aus einem Eingabefeld heraus.
         *
         * Die Eigenschaft gehoert zur ACTION, nicht zur Nutzereinstellung:
         * gelesen wird sie deshalb aus `defaultHotkeys`, nicht aus der
         * zusammengefuehrten Konfiguration. Wer die Taste umbelegt, aendert
         * die Taste — nicht, ob sie beim Tippen wirkt.
         */
        allowInEditable?: boolean;
    };
}

/**
 * Generic JSON-typed storage slot. SettingsManager hands a slot
 * pointing into the unified settings blob (`core.hotkeyConfig`) so the
 * manager keeps its own parse/validate logic but doesn't own a
 * standalone localStorage key. Tests can pass an in-memory slot.
 */
export interface HotkeyConfigSlot {
    get(): unknown;
    set(value: HotkeyConfig): void;
}

/** Discriminated union — exactly one of `configSlot` (preferred) or
 * `configStorageKey` (deprecated) must be provided. */
export type HotkeyManagerConfig = (
    | {
          readonly configSlot: HotkeyConfigSlot;
          readonly configStorageKey?: never;
          readonly defaultHotkeys: HotkeyConfig;
      }
    | {
          /** @deprecated Use `configSlot`. */
          readonly configStorageKey: string;
          readonly configSlot?: never;
          readonly defaultHotkeys: HotkeyConfig;
      }
) & {
    /** Attach the global `document` keydown listener (default true). Set false
     * to embed MOWS without its app-wide hotkeys — e.g. a focused app that
     * must not have `mod+z` / `mod+k` intercepted while a user types. */
    readonly globalListener?: boolean;
};

export class HotkeyManager {
    private actionManager: ActionManager;
    private hotkeyConfig: HotkeyConfig;
    private config: HotkeyManagerConfig;
    private slot: HotkeyConfigSlot;
    /** Bound `keydown` handler, kept as a field so {@link destroy} can
     * remove exactly the listener {@link attach} added. `undefined` while
     * detached — its presence also makes `attach()` idempotent. */
    private keydownHandler?: (event: KeyboardEvent) => void;
    /** Listeners notified whenever the hotkey config mutates (bind / reset /
     * delete). Lets UI (KeyboardShortcutEditor, ActionDisplay) stay in sync
     * with changes made from anywhere — a second editor instance, settings
     * import, undo of a hotkey change — instead of relying on `forceUpdate`
     * after the component's own mutations only. */
    private listeners = new Set<() => void>();

    constructor(actionManager: ActionManager, config: HotkeyManagerConfig) {
        this.actionManager = actionManager;
        this.config = config;
        this.slot = resolveHotkeyConfigSlot(config);
        this.hotkeyConfig = this.loadHotkeyConfig();
        this.mergeWithDefaultHotkeys();
        // NOTE: the global `document` listener is intentionally NOT attached
        // in the constructor. React StrictMode double-invokes class
        // constructors in dev, which would register two listeners and
        // dispatch every hotkey twice. Attachment is deferred to `attach()`,
        // called from the provider's `componentDidMount`, and torn down in
        // `destroy()` from `componentWillUnmount`.
    }

    /**
     * Attach the global `document` keydown listener. Idempotent — a second
     * call while already attached is a no-op, so StrictMode's
     * mount→unmount→remount and repeated `componentDidMount`s cannot
     * double-register. Respects `config.globalListener === false`
     * (embedding apps that keep native `mod+z` etc.).
     */
    attach = (): void => {
        if (this.config.globalListener === false) return;
        if (this.keydownHandler) return;
        if (typeof document === `undefined`) return;

        this.keydownHandler = (event: KeyboardEvent) => {
            // Don't hijack keys while the user is typing in an editable element
            // (text field / textarea / contenteditable). Otherwise app-wide
            // hotkeys like `mod+z` would steal native undo from inputs. App
            // chrome hotkeys still work everywhere else.
            const keyCombo = this.formatKeyCombo(event);
            const actionId = this.getActionByHotkey(keyCombo);
            // Die Sperre fuer Eingabefelder greift jetzt PRO ACTION statt
            // pauschal. Vorher fiel jedes Ereignis aus einem Textfeld heraus,
            // bevor die Kombination ueberhaupt gebildet wurde — damit war auch
            // die Befehlspalette beim Tippen unerreichbar, obwohl sie mit
            // Bearbeitung nichts zu tun hat.
            if (
                actionId &&
                isEditableTarget(event.target) &&
                this.config.defaultHotkeys[actionId]?.allowInEditable !== true
            ) {
                return;
            }
            if (actionId) {
                log.debug(`Hotkey pressed: ${keyCombo}, triggering action: ${actionId}`);
                event.preventDefault();
                // Pass the event through so ActionManager can read the live
                // modifier mask, run modifier-variant predicates, and record
                // accurate modifiers in the audit log. Without this every
                // hotkey-dispatched action sees `NO_MODIFIERS`.
                this.actionManager.dispatchAction(actionId, event);
            }
        };
        document.addEventListener(`keydown`, this.keydownHandler);
    };

    /**
     * Remove the global keydown listener. Call from the provider's
     * `componentWillUnmount` so an unmount/remount (tests, HMR, embedded
     * apps) never leaves a listener dispatching into a dead manager.
     */
    destroy = (): void => {
        if (this.keydownHandler && typeof document !== `undefined`) {
            document.removeEventListener(`keydown`, this.keydownHandler);
        }
        this.keydownHandler = undefined;
    };

    /**
     * Subscribe to hotkey-config mutations. Returns an unsubscribe function.
     * Mirrors `SettingsManager.subscribe` so React views can wire it into
     * `useSyncExternalStore` or a class-component `forceUpdate` bridge.
     */
    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    private notify = (): void => {
        this.listeners.forEach((listener) => listener());
    };

    getActionByHotkey = (keyCombo: string): string | null => {
        for (const actionId in this.hotkeyConfig) {
            if (this.hotkeyConfig[actionId].keyCombinations?.includes(keyCombo)) {
                return actionId;
            }
        }
        return null;
    };

    getHotkeysByActionId = (actionId: string): string[] => {
        return this.hotkeyConfig[actionId]?.keyCombinations || [];
    };

    /**
     * Return every OTHER actionId already bound to `combo`, so a caller (or
     * this manager) can surface a collision instead of letting one binding
     * silently shadow the other by object-key iteration order. `dispatch`
     * (via {@link getActionByHotkey}) only ever fires the first match, so an
     * unresolved conflict means one action never triggers.
     */
    getConflictingActionIds = (combo: string, excludeActionId?: string): string[] => {
        const conflicts: string[] = [];
        for (const actionId in this.hotkeyConfig) {
            if (actionId === excludeActionId) continue;
            if (this.hotkeyConfig[actionId].keyCombinations?.includes(combo)) {
                conflicts.push(actionId);
            }
        }
        return conflicts;
    };

    updateHotkey = (actionId: string, newKeys: string[]): void => {
        // A rebinding that reuses a combo already bound elsewhere would make
        // one of the two actions silently unreachable (dispatch fires only the
        // first match). The KeyboardShortcutEditor guards this in its own UI,
        // but a programmatic caller doesn't — warn so the collision is
        // debuggable rather than invisible.
        for (const combo of newKeys) {
            const conflicts = this.getConflictingActionIds(combo, actionId);
            if (conflicts.length > 0) {
                log.warn(
                    `Hotkey conflict: "${combo}" assigned to "${actionId}" is already bound to ${conflicts
                        .map((id) => `"${id}"`)
                        .join(`, `)}; only one will fire.`
                );
            }
        }

        // Assign a fresh entry object instead of mutating the existing one:
        // after `mergeWithDefaultHotkeys` an entry can still be the very object
        // held in `config.defaultHotkeys`, so mutating it in place would
        // corrupt the default we diff against in `computeUserOverrides`.
        this.hotkeyConfig[actionId] = { keyCombinations: newKeys };
        this.saveHotkeyConfig(this.hotkeyConfig);
        this.notify();
    };

    resetActionHotkeysToDefault = (actionId: string): void => {
        const defaultActionHotkeys = this.config.defaultHotkeys[actionId];

        if (defaultActionHotkeys) {
            this.hotkeyConfig[actionId] = { ...defaultActionHotkeys };
        } else {
            delete this.hotkeyConfig[actionId];
        }
        this.saveHotkeyConfig(this.hotkeyConfig);
        this.notify();
    };

    resetAllToDefaults = (): void => {
        this.hotkeyConfig = { ...this.config.defaultHotkeys };
        this.saveHotkeyConfig(this.hotkeyConfig);
        this.notify();
    };

    formatKeyCombo(event: KeyboardEvent | React.KeyboardEvent): string {
        const mac = isMacPlatform();
        const keys: string[] = [];

        // `mod` = the platform's primary command modifier: Cmd on Mac, Ctrl
        // elsewhere. `ctrl` and `meta` remain available as literal modifiers
        // for the rare case a hotkey needs to bind to the non-primary key.
        if (mac) {
            if (event.metaKey) keys.push(`mod`);
            if (event.ctrlKey) keys.push(`ctrl`);
        } else {
            if (event.ctrlKey) keys.push(`mod`);
            if (event.metaKey) keys.push(`meta`);
        }
        if (event.altKey) keys.push(`alt`);
        if (event.shiftKey) keys.push(`shift`);

        let key = event.key.toLowerCase();
        if (![`control`, `alt`, `shift`, `meta`].includes(key)) {
            if (key === `escape`) key = `esc`;
            if (key === ` `) key = `space`;
            keys.push(key);
        }

        return keys.join(`+`);
    }

    parseKeyCombo = (combo: string): string => {
        return combo
            .replace(/\s+/g, ``)
            .split(`+`)
            .map((k) => k.charAt(0).toUpperCase() + k.slice(1))
            .join(` + `);
    };

    mergeWithDefaultHotkeys = (): void => {
        // In-memory config is the effective merge (defaults ← user overrides)
        // so lookups (getActionByHotkey / getHotkeysByActionId) see the full
        // set. Crucially we do NOT persist here: the old code wrote the full
        // merged map on every startup, which froze the stored defaults — any
        // later change to a default binding for an existing actionId was
        // permanently shadowed by the persisted copy and never reached existing
        // users. Only user overrides are persisted (see saveHotkeyConfig), and
        // defaults are re-merged at load time.
        this.hotkeyConfig = { ...this.config.defaultHotkeys, ...this.hotkeyConfig };
        this.warnOnMergeConflicts();
    };

    /** Log once for every key combination shared by two or more actionIds in
     * the effective config, so a default/override collision is discoverable
     * instead of being resolved invisibly by object-key iteration order. */
    private warnOnMergeConflicts = (): void => {
        const comboOwners = new Map<string, string[]>();
        for (const actionId in this.hotkeyConfig) {
            for (const combo of this.hotkeyConfig[actionId].keyCombinations ?? []) {
                const owners = comboOwners.get(combo) ?? [];
                owners.push(actionId);
                comboOwners.set(combo, owners);
            }
        }
        for (const [combo, owners] of comboOwners) {
            if (owners.length > 1) {
                log.warn(
                    `Hotkey conflict: "${combo}" is bound to ${owners
                        .map((id) => `"${id}"`)
                        .join(`, `)}; only the first will fire.`
                );
            }
        }
    };

    /** Persist ONLY the user's overrides (entries that differ from the shipped
     * defaults), not the full merged map. Merging defaults at read time means a
     * future change to a default binding reaches existing users instead of
     * being shadowed by a stale persisted default. */
    private saveHotkeyConfig = (mergedConfig: HotkeyConfig): void => {
        const overrides = this.computeUserOverrides(mergedConfig);
        log.debug(`Saving user hotkey overrides:`, overrides);
        this.slot.set(overrides);
    };

    private computeUserOverrides = (merged: HotkeyConfig): HotkeyConfig => {
        const defaults = this.config.defaultHotkeys;
        const overrides: HotkeyConfig = {};
        for (const actionId in merged) {
            const def = defaults[actionId];
            if (!def || !combosEqual(def.keyCombinations, merged[actionId].keyCombinations)) {
                overrides[actionId] = merged[actionId];
            }
        }
        return overrides;
    };

    private loadHotkeyConfig = (): HotkeyConfig => {
        const stored = this.slot.get();
        if (!stored || typeof stored !== `object`) return {};
        try {
            return migrateLegacyModifierTokens(stored as HotkeyConfig);
        } catch (error) {
            log.warn(`Failed to migrate stored hotkey config; starting fresh`, error);
            return {};
        }
    };
}

/** Order-insensitive equality of two keyCombination arrays. Used to decide
 * whether a merged entry still matches its shipped default (and so should be
 * omitted from the persisted user-override set). */
const combosEqual = (a: string[] | undefined, b: string[] | undefined): boolean => {
    const left = [...(a ?? [])].sort();
    const right = [...(b ?? [])].sort();
    if (left.length !== right.length) return false;
    return left.every((combo, index) => combo === right[index]);
};

/**
 * Pick the right slot implementation from the manager config. New
 * callers pass a `configSlot`; legacy callers (tests, older apps)
 * still set `configStorageKey` and get a localStorage-backed slot.
 */
const resolveHotkeyConfigSlot = (config: HotkeyManagerConfig): HotkeyConfigSlot => {
    if (config.configSlot && config.configStorageKey) {
        throw new Error(
            `HotkeyManager: provide either configSlot OR configStorageKey, not both`
        );
    }
    if (config.configSlot) return config.configSlot;
    if (config.configStorageKey) {
        const key = config.configStorageKey;
        // Resolved once per manager; a blocked or absent localStorage falls
        // back to memory so a rebind still applies for this page session.
        const storage = getWebStorageOrMemory(`localStorage`);
        return {
            get: () => {
                const raw = storage.getItem(key);
                if (!raw) return undefined;
                try {
                    return JSON.parse(raw) as unknown;
                } catch (error) {
                    log.warn(`Failed to parse stored hotkey config at ${key}`, error);
                    return undefined;
                }
            },
            set: (value) => {
                storage.setItem(key, JSON.stringify(value));
            }
        };
    }
    throw new Error(
        `HotkeyManager requires either configSlot or configStorageKey in its config`
    );
};

/**
 * Rewrites the platform-primary modifier in stored hotkey configs from the
 * pre-`mod` format (`ctrl` on non-Mac, `meta` on Mac) to the new `mod` token.
 * Without this, user-saved bindings never match the new dispatch path.
 */
const migrateLegacyModifierTokens = (config: HotkeyConfig): HotkeyConfig => {
    const mac = isMacPlatform();
    const legacyPrimary = mac ? `meta` : `ctrl`;
    const result: HotkeyConfig = {};
    for (const [actionId, entry] of Object.entries(config)) {
        const combos = entry.keyCombinations;
        if (!combos) {
            result[actionId] = entry;
            continue;
        }
        result[actionId] = {
            keyCombinations: combos.map((combo) =>
                combo
                    .split(`+`)
                    .map((token) => (token === legacyPrimary ? `mod` : token))
                    .join(`+`)
            )
        };
    }
    return result;
};
