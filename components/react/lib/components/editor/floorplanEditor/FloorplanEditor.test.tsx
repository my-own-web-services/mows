import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { FloorplanDocument } from "./types";
import FloorplanEditor from "./FloorplanEditor";

const emptyDocument: FloorplanDocument = {
    schemaVersion: 1,
    levels: [
        {
            id: `l1`,
            name: `EG`,
            ordinal: 0,
            elevation: 0,
            background: null,
            elements: []
        }
    ]
};

/** jsdom has no layout: pointer maths runs off getBoundingClientRect, so a
 *  stubbed rect makes the whole viewport pipeline testable (ColorCurves
 *  precedent). */
const stubStageRect = (width = 800, height = 600) => {
    const svg = screen.getByTestId(`floorplan-stage`);
    svg.getBoundingClientRect = () =>
        ({
            left: 0,
            top: 0,
            right: width,
            bottom: height,
            width,
            height,
            x: 0,
            y: 0,
            toJSON: () => ({})
        }) as DOMRect;
    return svg;
};

const viewBox = (svg: Element) => {
    const [x, y, w, h] = (svg.getAttribute(`viewBox`) as string).split(` `).map(Number);
    return { x, y, w, h };
};

const renderEditor = () =>
    render(<FloorplanEditor value={emptyDocument} onChange={() => undefined} />);

describe(`FloorplanEditor viewport`, () => {
    it(`renders the stage with the select tool armed`, () => {
        renderEditor();
        expect(screen.getByTestId(`floorplan-stage`)).toBeInTheDocument();
        expect(screen.getByTestId(`fp-tool-select`)).toHaveAttribute(`aria-pressed`, `true`);
        expect(screen.getByTestId(`floorplan-stage`)).toHaveAttribute(`data-cursor`, `default`);
    });

    it(`wheel-zooms at the cursor and keeps that world point stationary`, () => {
        renderEditor();
        const svg = stubStageRect();
        const before = viewBox(svg);
        // World point under client (200, 150) before the zoom…
        const worldX = before.x + (200 / 800) * before.w;
        const worldY = before.y + (150 / 600) * before.h;

        fireEvent.wheel(svg, { deltaY: -100, clientX: 200, clientY: 150 });
        const after = viewBox(svg);
        expect(after.w).toBeLessThan(before.w);
        // …must still sit at the same relative screen position afterwards.
        expect(after.x + (200 / 800) * after.w).toBeCloseTo(worldX, 6);
        expect(after.y + (150 / 600) * after.h).toBeCloseTo(worldY, 6);

        fireEvent.wheel(svg, { deltaY: 100, clientX: 200, clientY: 150 });
        expect(viewBox(svg).w).toBeCloseTo(before.w, 6);
    });

    it(`pans with the pan tool by the dragged distance`, async () => {
        renderEditor();
        const svg = stubStageRect();
        await userEvent.click(screen.getByTestId(`fp-tool-pan`));
        expect(svg).toHaveAttribute(`data-cursor`, `grab`);

        const before = viewBox(svg);
        fireEvent.pointerDown(svg, {
            button: 0,
            pointerId: 1,
            clientX: 400,
            clientY: 300
        });
        expect(svg).toHaveAttribute(`data-cursor`, `grabbing`);
        fireEvent.pointerMove(svg, { pointerId: 1, clientX: 480, clientY: 260 });
        const during = viewBox(svg);
        expect(during.x).toBeCloseTo(before.x - 80 * (before.w / 800), 6);
        expect(during.y).toBeCloseTo(before.y + 40 * (before.h / 600), 6);

        fireEvent.pointerUp(svg, { pointerId: 1 });
        expect(svg).toHaveAttribute(`data-cursor`, `grab`);
    });

    it(`pans with the middle button while the select tool stays armed`, () => {
        renderEditor();
        const svg = stubStageRect();
        const before = viewBox(svg);
        fireEvent.pointerDown(svg, {
            button: 1,
            pointerId: 2,
            clientX: 100,
            clientY: 100
        });
        fireEvent.pointerMove(svg, { pointerId: 2, clientX: 20, clientY: 100 });
        expect(viewBox(svg).x).toBeCloseTo(before.x + 80 * (before.w / 800), 6);
        fireEvent.pointerUp(svg, { pointerId: 2 });
        expect(screen.getByTestId(`fp-tool-select`)).toHaveAttribute(`aria-pressed`, `true`);
    });

    it(`holding Space shows the hand and drag-pans with any tool`, () => {
        renderEditor();
        const svg = stubStageRect();
        const container = screen.getByTestId(`floorplan-editor`);
        container.focus();

        fireEvent.keyDown(document, { code: `Space`, key: ` ` });
        expect(svg).toHaveAttribute(`data-cursor`, `grab`);

        const before = viewBox(svg);
        fireEvent.pointerDown(svg, {
            button: 0,
            pointerId: 3,
            clientX: 300,
            clientY: 300
        });
        fireEvent.pointerMove(svg, { pointerId: 3, clientX: 300, clientY: 360 });
        expect(viewBox(svg).y).toBeCloseTo(before.y - 60 * (before.h / 600), 6);
        fireEvent.pointerUp(svg, { pointerId: 3 });

        fireEvent.keyUp(document, { code: `Space`, key: ` ` });
        expect(svg).toHaveAttribute(`data-cursor`, `default`);
    });

    it(`never engages Space-pan while an interactive control has focus`, async () => {
        renderEditor();
        const svg = stubStageRect();
        const toolButton = screen.getByTestId(`fp-tool-select`);
        toolButton.focus();
        fireEvent.keyDown(document, { code: `Space`, key: ` ` });
        expect(svg).toHaveAttribute(`data-cursor`, `default`);
    });
});
