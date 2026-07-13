import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MowsContextType, MowsProvider, useMows } from "./MowsContext";

let renderCount = 0;
let captured: MowsContextType | null = null;

const Consumer = () => {
    renderCount++;
    captured = useMows();
    return <div data-testid={`consumer`} />;
};

describe(`MowsProvider does not re-render on device-only settings writes`, () => {
    beforeEach(() => {
        localStorage.clear();
        renderCount = 0;
        captured = null;
    });

    afterEach(() => {
        localStorage.clear();
    });

    it(`does not re-render context consumers when only device.auditLog changes`, () => {
        render(
            <MowsProvider storagePrefix={`sync-audit`} dnd={false}>
                <Consumer />
            </MowsProvider>
        );
        const baseline = renderCount;

        // A device-only write (audit-log append happens on every action
        // dispatch) must NOT trigger a whole-app context resync/re-render.
        act(() => {
            captured!.settingsManager.setDevice(`auditLog`, [{ id: `a1` }]);
        });

        expect(renderCount).toBe(baseline);
    });

    it(`still re-renders consumers when a core-derived value changes via the blob`, () => {
        render(
            <MowsProvider storagePrefix={`sync-core`} dnd={false}>
                <Consumer />
            </MowsProvider>
        );
        const baseline = renderCount;

        // A core write reaches syncStateFromBlob through the `*` subscriber and
        // must propagate (proves the bail is scoped to genuinely-unchanged
        // derived state, not a blanket short-circuit).
        act(() => {
            captured!.settingsManager.setCore(`temperatureUnit`, `fahrenheit`);
        });

        expect(renderCount).toBeGreaterThan(baseline);
        expect(captured!.currentTemperatureUnit).toBe(`fahrenheit`);
    });
});
