import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionManager } from "./ActionManager";
import { HotkeyManager } from "./HotkeyManager";
import { log } from "../logging";

const buildManager = (configKey: string) => {
    const actionManager = new ActionManager({
        recentActionsStorageKey: `recent-${configKey}`,
        maxRecentActions: 5
    });
    const hotkeyManager = new HotkeyManager(actionManager, {
        configStorageKey: configKey,
        defaultHotkeys: {}
    });
    return { actionManager, hotkeyManager };
};

describe(`HotkeyManager`, () => {
    let originalUserAgent: PropertyDescriptor | undefined;

    beforeEach(() => {
        localStorage.clear();
        originalUserAgent = Object.getOwnPropertyDescriptor(navigator, `userAgent`);
        Object.defineProperty(navigator, `userAgent`, {
            value: `Mozilla/5.0 (X11; Linux x86_64)`,
            configurable: true
        });
    });

    afterEach(() => {
        if (originalUserAgent) {
            Object.defineProperty(navigator, `userAgent`, originalUserAgent);
        }
        localStorage.clear();
    });

    it(`formats Ctrl+Shift+P as mod+shift+p on a non-Mac platform`, () => {
        const { hotkeyManager } = buildManager(`hk-format-1`);
        const combo = hotkeyManager.formatKeyCombo(
            new KeyboardEvent(`keydown`, {
                key: `P`,
                ctrlKey: true,
                shiftKey: true
            })
        );
        expect(combo).toBe(`mod+shift+p`);
    });

    it(`migrates legacy ctrl-based stored configs to mod on first load`, () => {
        const configKey = `hk-migrate-1`;
        // Simulate a config saved by a previous version of the app, before
        // the `mod` token existed.
        localStorage.setItem(
            configKey,
            JSON.stringify({
                "ui.open-command-palette": { keyCombinations: [`ctrl+shift+p`] },
                "ui.toggle-theme": { keyCombinations: [`ctrl+shift+t`, `alt+t`] }
            })
        );

        const { hotkeyManager } = buildManager(configKey);

        expect(hotkeyManager.getHotkeysByActionId(`ui.open-command-palette`)).toEqual([
            `mod+shift+p`
        ]);
        expect(hotkeyManager.getHotkeysByActionId(`ui.toggle-theme`)).toEqual([
            `mod+shift+t`,
            `alt+t`
        ]);
    });

    it(`leaves modifierless combos untouched during migration`, () => {
        const configKey = `hk-migrate-2`;
        localStorage.setItem(
            configKey,
            JSON.stringify({
                "ui.escape": { keyCombinations: [`escape`] }
            })
        );
        const { hotkeyManager } = buildManager(configKey);
        expect(hotkeyManager.getHotkeysByActionId(`ui.escape`)).toEqual([`escape`]);
    });

    it(`recovers from corrupt stored config by starting fresh`, () => {
        const configKey = `hk-corrupt`;
        localStorage.setItem(configKey, `not-json-{`);
        const { hotkeyManager } = buildManager(configKey);
        expect(hotkeyManager.getHotkeysByActionId(`anything`)).toEqual([]);
    });

    it(`does not attach a global listener from the constructor`, () => {
        const { actionManager } = buildManager(`hk-no-auto-attach`);
        const spy = vi.spyOn(actionManager, `dispatchAction`);
        new HotkeyManager(actionManager, {
            configStorageKey: `hk-no-auto-attach-cfg`,
            defaultHotkeys: { "test.action": { keyCombinations: [`mod+k`] } }
        });
        document.dispatchEvent(new KeyboardEvent(`keydown`, { key: `k`, ctrlKey: true }));
        // No attach() call → no listener → no dispatch. Guards against
        // StrictMode double-construction double-registering.
        expect(spy).not.toHaveBeenCalled();
    });

    it(`attach() is idempotent and destroy() removes the listener`, () => {
        const { actionManager } = buildManager(`hk-attach`);
        const spy = vi.spyOn(actionManager, `dispatchAction`);
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: `hk-attach-cfg`,
            defaultHotkeys: { "test.action": { keyCombinations: [`mod+k`] } }
        });

        // Two attach() calls must register exactly one listener.
        hotkeyManager.attach();
        hotkeyManager.attach();
        document.dispatchEvent(new KeyboardEvent(`keydown`, { key: `k`, ctrlKey: true }));
        expect(spy).toHaveBeenCalledTimes(1);

        // After destroy() the listener is gone — no further dispatch.
        hotkeyManager.destroy();
        document.dispatchEvent(new KeyboardEvent(`keydown`, { key: `k`, ctrlKey: true }));
        expect(spy).toHaveBeenCalledTimes(1);
    });

    it(`attach() respects globalListener: false (opt-out)`, () => {
        const { actionManager } = buildManager(`hk-opt-out`);
        const spy = vi.spyOn(actionManager, `dispatchAction`);
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: `hk-opt-out-cfg`,
            defaultHotkeys: { "test.action": { keyCombinations: [`mod+k`] } },
            globalListener: false
        });
        hotkeyManager.attach();
        document.dispatchEvent(new KeyboardEvent(`keydown`, { key: `k`, ctrlKey: true }));
        expect(spy).not.toHaveBeenCalled();
        hotkeyManager.destroy();
    });

    it(`does not persist anything on startup (defaults are merged at read time)`, () => {
        const configKey = `hk-no-startup-write`;
        const actionManager = new ActionManager({
            recentActionsStorageKey: `recent-${configKey}`,
            maxRecentActions: 5
        });
        new HotkeyManager(actionManager, {
            configStorageKey: configKey,
            defaultHotkeys: { "core.a": { keyCombinations: [`mod+a`] } }
        });
        // The old code wrote the full merged map here, freezing the defaults.
        expect(localStorage.getItem(configKey)).toBeNull();
    });

    it(`persists only user overrides, not the shipped defaults`, () => {
        const configKey = `hk-overrides-only`;
        const actionManager = new ActionManager({
            recentActionsStorageKey: `recent-${configKey}`,
            maxRecentActions: 5
        });
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: configKey,
            defaultHotkeys: { "core.a": { keyCombinations: [`mod+a`] } }
        });

        hotkeyManager.updateHotkey(`user.b`, [`mod+b`]);

        const stored = JSON.parse(localStorage.getItem(configKey)!);
        expect(stored).toEqual({ "user.b": { keyCombinations: [`mod+b`] } });
        // The unchanged default must NOT be written back.
        expect(stored[`core.a`]).toBeUndefined();
        // ...but it stays available for lookups via the in-memory merge.
        expect(hotkeyManager.getHotkeysByActionId(`core.a`)).toEqual([`mod+a`]);
    });

    it(`persists an override of a default, but not a reset-to-default`, () => {
        const configKey = `hk-override-default`;
        const actionManager = new ActionManager({
            recentActionsStorageKey: `recent-${configKey}`,
            maxRecentActions: 5
        });
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: configKey,
            defaultHotkeys: { "core.a": { keyCombinations: [`mod+a`] } }
        });

        hotkeyManager.updateHotkey(`core.a`, [`mod+x`]);
        expect(JSON.parse(localStorage.getItem(configKey)!)).toEqual({
            "core.a": { keyCombinations: [`mod+x`] }
        });

        hotkeyManager.resetActionHotkeysToDefault(`core.a`);
        // Back to the default → no override remains persisted.
        expect(JSON.parse(localStorage.getItem(configKey)!)).toEqual({});
    });

    it(`lets a changed default reach an existing user (no frozen persisted default)`, () => {
        const configKey = `hk-default-evolves`;
        // Existing user's stored blob holds only their own override.
        localStorage.setItem(
            configKey,
            JSON.stringify({ "user.b": { keyCombinations: [`mod+b`] } })
        );
        const actionManager = new ActionManager({
            recentActionsStorageKey: `recent-${configKey}`,
            maxRecentActions: 5
        });
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: configKey,
            // A NEW default binding for core.a shipped in this version.
            defaultHotkeys: { "core.a": { keyCombinations: [`mod+new`] } }
        });
        expect(hotkeyManager.getHotkeysByActionId(`core.a`)).toEqual([`mod+new`]);
        expect(hotkeyManager.getHotkeysByActionId(`user.b`)).toEqual([`mod+b`]);
    });

    it(`warns when a rebinding collides with an existing binding`, () => {
        const configKey = `hk-conflict`;
        const actionManager = new ActionManager({
            recentActionsStorageKey: `recent-${configKey}`,
            maxRecentActions: 5
        });
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: configKey,
            defaultHotkeys: { "core.a": { keyCombinations: [`mod+a`] } }
        });
        const warnSpy = vi.spyOn(log, `warn`).mockImplementation(() => {});
        hotkeyManager.updateHotkey(`user.b`, [`mod+a`]);
        expect(warnSpy).toHaveBeenCalled();
        expect(warnSpy.mock.calls.some((c) => String(c[0]).includes(`Hotkey conflict`))).toBe(
            true
        );
        warnSpy.mockRestore();
    });

    it(`reports conflicting action ids without firing on a clean binding`, () => {
        const configKey = `hk-conflict-query`;
        const actionManager = new ActionManager({
            recentActionsStorageKey: `recent-${configKey}`,
            maxRecentActions: 5
        });
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: configKey,
            defaultHotkeys: { "core.a": { keyCombinations: [`mod+a`] } }
        });
        expect(hotkeyManager.getConflictingActionIds(`mod+a`, `user.b`)).toEqual([`core.a`]);
        // Excluding the owner itself reports no conflict.
        expect(hotkeyManager.getConflictingActionIds(`mod+a`, `core.a`)).toEqual([]);
        // A free combo has no conflicts.
        expect(hotkeyManager.getConflictingActionIds(`mod+z`)).toEqual([]);
    });
});

// Die Befehlspalette liess sich beim Tippen nicht oeffnen — und beim Tippen
// sucht man Befehle. Ursache war eine PAUSCHALE Sperre: Jedes Ereignis aus
// einem Eingabefeld fiel heraus, bevor die Kombination ueberhaupt gebildet
// wurde. Der Schutz ist richtig, aber er gilt der BEARBEITUNG (`mod+z` muss
// das native Rueckgaengig bleiben), nicht der App-Steuerung.
//
// Deshalb entscheidet das jetzt die Action selbst, ueber `allowInEditable`.
describe(`HotkeyManager – Eingabefelder`, () => {
    const bauen = (schluessel: string) => {
        const actionManager = new ActionManager({
            recentActionsStorageKey: `recent-${schluessel}`,
            maxRecentActions: 5
        });
        const hotkeyManager = new HotkeyManager(actionManager, {
            configStorageKey: schluessel,
            defaultHotkeys: {
                [`app.palette`]: { keyCombinations: [`mod+k`], allowInEditable: true },
                [`app.undo`]: { keyCombinations: [`mod+z`] }
            }
        });
        const gerufen: string[] = [];
        actionManager.dispatchAction = ((id: string) => {
            gerufen.push(id);
        }) as typeof actionManager.dispatchAction;
        hotkeyManager.attach();
        return { hotkeyManager, gerufen };
    };

    const tippenIn = (el: HTMLElement, key: string) => {
        const ev = new KeyboardEvent(`keydown`, {
            key,
            ctrlKey: true,
            bubbles: true,
            cancelable: true
        });
        Object.defineProperty(ev, `target`, { value: el, configurable: true });
        document.dispatchEvent(ev);
        return ev;
    };

    it(`laesst die Palette auch aus einem Textfeld heraus zu, das Rueckgaengig aber nicht`, () => {
        const feld = document.createElement(`textarea`);
        document.body.appendChild(feld);
        const { gerufen, hotkeyManager } = bauen(`hk-editable-1`);

        tippenIn(feld, `k`);
        expect(gerufen, `die Palette muss beim Tippen erreichbar sein`).toContain(`app.palette`);

        tippenIn(feld, `z`);
        expect(
            gerufen,
            `mod+z im Textfeld muss das native Rueckgaengig bleiben`
        ).not.toContain(`app.undo`);

        hotkeyManager.destroy();
        feld.remove();
    });

    it(`laesst beide Kombinationen ausserhalb von Eingabefeldern zu`, () => {
        const div = document.createElement(`div`);
        document.body.appendChild(div);
        const { gerufen, hotkeyManager } = bauen(`hk-editable-2`);

        tippenIn(div, `k`);
        tippenIn(div, `z`);
        expect(gerufen).toContain(`app.palette`);
        expect(gerufen).toContain(`app.undo`);

        hotkeyManager.destroy();
        div.remove();
    });
});
