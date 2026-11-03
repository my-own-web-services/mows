import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    getWebStorage,
    getWebStorageOrMemory,
    MemoryStorage,
    readStorageItem,
    removeStorageItem,
    writeStorageItem,
    type WebStorageKind
} from "./webStorage";

// Chromium throws exactly this from the `window.localStorage` /
// `window.sessionStorage` getter when the user blocks site data (and on
// opaque origins such as sandboxed iframes). Firefox with
// `dom.storage.enabled = false` returns `null` instead. Both are simulated
// here by shadowing jsdom's accessor on `window` (=== globalThis in vitest's
// jsdom environment, so the bare `localStorage` identifier is covered too).
type BlockMode = `throw` | `null`;

const KINDS: readonly WebStorageKind[] = [`localStorage`, `sessionStorage`];

const blockStorage = (mode: BlockMode, kinds: readonly WebStorageKind[] = KINDS): (() => void) => {
    const saved = kinds.map((kind) => [kind, Object.getOwnPropertyDescriptor(window, kind)] as const);
    for (const kind of kinds) {
        Object.defineProperty(window, kind, {
            configurable: true,
            get: () => {
                if (mode === `null`) return null;
                throw new DOMException(`Access is denied for this document.`, `SecurityError`);
            }
        });
    }
    return () => {
        for (const [kind, descriptor] of saved) {
            if (descriptor) Object.defineProperty(window, kind, descriptor);
            else delete (window as unknown as Record<string, unknown>)[kind];
        }
    };
};

// Spies are restored one by one: `vi.restoreAllMocks()` would also reset the
// global `matchMedia` mock that vitest.setup.ts installs once per file.
const spies: { mockRestore: () => void }[] = [];
const track = <T extends { mockRestore: () => void }>(spy: T): T => {
    spies.push(spy);
    return spy;
};

/** Console calls that would show up in a consumer's "no console errors" gate. */
const spyConsole = () => ({
    error: track(vi.spyOn(console, `error`).mockImplementation(() => {})),
    warn: track(vi.spyOn(console, `warn`).mockImplementation(() => {}))
});

let restore: (() => void) | undefined;

beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
});

afterEach(() => {
    restore?.();
    restore = undefined;
    for (const spy of spies.splice(0)) spy.mockRestore();
    vi.resetModules();
    window.localStorage.clear();
    window.sessionStorage.clear();
});

describe(`blockStorage test helper`, () => {
    it(`really makes the bare identifier throw like Chromium does`, () => {
        restore = blockStorage(`throw`);
        expect(() => typeof localStorage).toThrow(`Access is denied for this document.`);
        expect(() => window.sessionStorage).toThrow(DOMException);
    });
});

describe(`getWebStorage`, () => {
    it.each(KINDS)(`returns the browser %s when it is available`, (kind) => {
        expect(getWebStorage(kind)).toBe(window[kind]);
    });

    it.each(KINDS)(`returns undefined instead of throwing when the %s getter throws`, (kind) => {
        restore = blockStorage(`throw`, [kind]);
        expect(getWebStorage(kind)).toBeUndefined();
    });

    it.each(KINDS)(`returns undefined when %s is null (Firefox, storage disabled)`, (kind) => {
        restore = blockStorage(`null`, [kind]);
        expect(getWebStorage(kind)).toBeUndefined();
    });
});

describe(`read/write/removeStorageItem`, () => {
    it(`round-trip through the real storage when it is available`, () => {
        expect(writeStorageItem(`localStorage`, `k`, `v`)).toBe(true);
        expect(window.localStorage.getItem(`k`)).toBe(`v`);
        expect(readStorageItem(`localStorage`, `k`)).toBe(`v`);
        removeStorageItem(`localStorage`, `k`);
        expect(window.localStorage.getItem(`k`)).toBeNull();
    });

    it.each<BlockMode>([`throw`, `null`])(`never throw with blocked storage (%s)`, (mode) => {
        restore = blockStorage(mode);
        expect(readStorageItem(`localStorage`, `k`)).toBeNull();
        expect(writeStorageItem(`sessionStorage`, `k`, `v`)).toBe(false);
        expect(() => removeStorageItem(`localStorage`, `k`)).not.toThrow();
    });

    it(`report a rejected write (quota) as false instead of throwing`, () => {
        track(vi.spyOn(Storage.prototype, `setItem`).mockImplementation(() => {
            throw new DOMException(`quota`, `QuotaExceededError`);
        }));
        expect(writeStorageItem(`localStorage`, `k`, `v`)).toBe(false);
    });

    it(`treat a throwing getItem as a missing value`, () => {
        track(vi.spyOn(Storage.prototype, `getItem`).mockImplementation(() => {
            throw new DOMException(`denied`, `SecurityError`);
        }));
        expect(readStorageItem(`localStorage`, `k`)).toBeNull();
    });
});

describe(`MemoryStorage / getWebStorageOrMemory`, () => {
    it(`has Storage semantics (strings, null for missing keys)`, () => {
        const memory = new MemoryStorage();
        expect(memory.getItem(`missing`)).toBeNull();
        memory.setItem(`n`, 5 as unknown as string);
        expect(memory.getItem(`n`)).toBe(`5`);
        memory.removeItem(`n`);
        expect(memory.getItem(`n`)).toBeNull();
    });

    it(`returns the real storage when available and memory when blocked`, () => {
        expect(getWebStorageOrMemory(`localStorage`)).toBe(window.localStorage);
        restore = blockStorage(`throw`);
        const fallback = getWebStorageOrMemory(`localStorage`);
        expect(fallback).toBeInstanceOf(MemoryStorage);
        fallback.setItem(`a`, `1`);
        expect(fallback.getItem(`a`)).toBe(`1`);
    });
});

// Everything below imports the modules AFTER blocking storage (fresh module
// registry per test) so module-evaluation-time access is covered too: the
// settings / undo managers used to read the storage getter at module load,
// which made the whole package import throw.
describe.each<BlockMode>([`throw`, `null`])(`with blocked storage (%s)`, (mode) => {
    it(`the logging module loads and saves its config without console output`, async () => {
        const consoleSpy = spyConsole();
        restore = blockStorage(mode);
        const { Logger } = await import(`./logging`);
        Logger.loadConfig();
        Logger.saveConfig();
        expect(consoleSpy.error).not.toHaveBeenCalled();
        expect(consoleSpy.warn).not.toHaveBeenCalled();
    });

    it(`MowsProvider renders its children and keeps settings in memory`, async () => {
        const consoleSpy = spyConsole();
        const pageErrors: unknown[] = [];
        const onError = (event: ErrorEvent) => pageErrors.push(event.error);
        window.addEventListener(`error`, onError);
        restore = blockStorage(mode);
        try {
            const { MowsProvider, useMows } = await import(`./mowsContext/MowsContext`);
            const { defaultThemes } = await import(`./themes`);
            const dark = defaultThemes.find((theme) => theme.id === `dark`);
            expect(dark).toBeDefined();

            const Probe = () => {
                const mows = useMows();
                return (
                    <>
                        <output data-testid={`theme`}>{mows.currentTheme.id}</output>
                        <button type={`button`} onClick={() => void mows.setTheme(dark!)}>
                            dark
                        </button>
                    </>
                );
            };

            // Same shape as the consumer that hit the bug (fdf admin).
            render(
                <MowsProvider storagePrefix={`fdf-admin`} dnd={false} globalHotkeys={false}>
                    <Probe />
                </MowsProvider>
            );

            expect(await screen.findByTestId(`theme`)).toBeInTheDocument();
            act(() => screen.getByRole(`button`, { name: `dark` }).click());
            await waitFor(() => expect(screen.getByTestId(`theme`)).toHaveTextContent(`dark`));
            expect(pageErrors).toEqual([]);
            expect(consoleSpy.error).not.toHaveBeenCalled();
        } finally {
            window.removeEventListener(`error`, onError);
        }
    });

    it(`SettingsManager keeps values in memory`, async () => {
        restore = blockStorage(mode);
        const { SettingsManager } = await import(`./mowsContext/SettingsManager`);
        const manager = new SettingsManager({ storagePrefix: `blocked` });
        manager.setCore(`language`, `de`);
        expect(manager.getCore(`language`)).toBe(`de`);
        manager.destroy();
    });

    it(`UndoStackManager keeps both stacks in memory`, async () => {
        restore = blockStorage(mode);
        const { UndoStackManager } = await import(`./mowsContext/UndoStackManager`);
        const manager = new UndoStackManager({ storagePrefix: `blocked` });
        const entry = { id: `1`, actionId: `a`, timestamp: 1 } as never;
        manager.replace([entry]);
        manager.replaceRedo([entry]);
        expect(manager.getStack()).toEqual([entry]);
        expect(manager.getRedoStack()).toEqual([entry]);
    });

    it(`ActionManager and HotkeyManager accept legacy storage keys and round-trip in memory`, async () => {
        restore = blockStorage(mode);
        const { Action, ActionManager, ActionVisibility } = await import(`./mowsContext/ActionManager`);
        const { HotkeyManager } = await import(`./mowsContext/HotkeyManager`);
        const actionManager = new ActionManager({
            recentActionsStorageKey: `blocked-recent`,
            maxRecentActions: 5
        });
        actionManager.defineAction(
            new Action({
                id: `blocked.action`,
                category: `test`,
                actionHandlers: new Map([
                    [
                        `default`,
                        {
                            id: `default`,
                            scopes: [`row`],
                            getState: () => ({ visibility: ActionVisibility.Shown }),
                            executeAction: () => undefined
                        }
                    ]
                ])
            })
        );
        actionManager.dispatchAction(`blocked.action`);
        // Re-read through the slot: the value must come back from memory.
        actionManager.loadRecentActions();
        expect(actionManager.getRecentCommands().map((r) => r.actionId)).toEqual([`blocked.action`]);

        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: `blocked-hotkeys`,
            defaultHotkeys: {},
            globalListener: false
        });
        hotkeyManager.updateHotkey(`blocked.action`, [`mod+b`]);
        expect(hotkeyManager.getHotkeysByActionId(`blocked.action`)).toEqual([`mod+b`]);
    });

    it(`the OIDC gate falls back to in-memory stores`, async () => {
        restore = blockStorage(mode);
        const { resolveOidcStorage } = await import(`./mowsContext/OidcAuthGate`);
        const { InMemoryWebStorage } = await import(`oidc-client-ts`);
        expect(resolveOidcStorage()).toBeInstanceOf(InMemoryWebStorage);
    });

    it(`signinRedirectSavePath still starts the sign-in`, async () => {
        restore = blockStorage(mode);
        const { signinRedirectSavePath } = await import(`./mowsContext/coreActions`);
        const signin = vi.fn(() => Promise.resolve());
        await signinRedirectSavePath(signin, `blocked_redirect`);
        expect(signin).toHaveBeenCalledTimes(1);
    });

    it(`imageEditor readNum falls back to the default`, async () => {
        restore = blockStorage(mode);
        const { readNum } = await import(`../components/input/imageEditor/storageNum`);
        expect(readNum(`blocked-num`, 0.5, 0, 1)).toBe(0.5);
    });
});

describe(`with storage available`, () => {
    it(`the OIDC gate keeps using localStorage`, async () => {
        const { resolveOidcStorage } = await import(`./mowsContext/OidcAuthGate`);
        expect(resolveOidcStorage()).toBe(window.localStorage);
    });

    it(`signinRedirectSavePath stores the current path`, async () => {
        const { signinRedirectSavePath } = await import(`./mowsContext/coreActions`);
        window.history.replaceState({}, ``, `/somewhere?x=1`);
        await signinRedirectSavePath(() => Promise.resolve(), `available_redirect`);
        expect(window.localStorage.getItem(`available_redirect`)).toBe(`/somewhere?x=1`);
    });
});

describe(`public entry`, () => {
    it(`exports the helpers so apps can read storage before mounting the provider`, async () => {
        const entry = await import(`../main`);
        const helpers = await import(`./webStorage`);
        for (const name of [
            `getWebStorage`,
            `getWebStorageOrMemory`,
            `readStorageItem`,
            `writeStorageItem`,
            `removeStorageItem`,
            `MemoryStorage`
        ] as const) {
            expect(entry[name]).toBe(helpers[name]);
        }
    }, 60_000);
});

// The PanelGroup itself never lays out in jsdom (no storage calls happen at
// all), so the integration is covered in a real browser by
// e2e/blockedStorage.spec.ts; here the adapter's contract.
describe(`resizablePanelStorage`, () => {
    it(`round-trips through localStorage under the given key`, async () => {
        const { resizablePanelStorage } = await import(`../components/ui/resizable`);
        resizablePanelStorage.setItem(`react-resizable-panels:x`, `{"a":1}`);
        expect(window.localStorage.getItem(`react-resizable-panels:x`)).toBe(`{"a":1}`);
        expect(resizablePanelStorage.getItem(`react-resizable-panels:x`)).toBe(`{"a":1}`);
    });

    it.each<BlockMode>([`throw`, `null`])(`never throws when storage is blocked (%s)`, async (mode) => {
        restore = blockStorage(mode);
        const { resizablePanelStorage } = await import(`../components/ui/resizable`);
        expect(resizablePanelStorage.getItem(`react-resizable-panels:x`)).toBeNull();
        expect(() => resizablePanelStorage.setItem(`react-resizable-panels:x`, `{}`)).not.toThrow();
    });
});
