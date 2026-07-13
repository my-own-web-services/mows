/** Integration tests for the rendering/selection phase of FloorplanEditor:
 *  canvas picking, shift-additive selection, marquee, the panel↔canvas hover
 *  and selection wiring, the wall→opening delete cascade, readOnly guarding
 *  and selection-prune-on-document-change. Geometry maths lives in its own
 *  unit suites; here we drive the real component through DOM events. */

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import type {
    DoorElement,
    FixtureElement,
    FloorplanChange,
    FloorplanDocument,
    WallElement,
    WindowElement,
    ZoneElement
} from "./types";
import { marqueeSelect, normalizeRect } from "./geometry/hitTest";
import FloorplanEditor from "./FloorplanEditor";

const wall: WallElement = {
    id: `w1`,
    kind: `wall`,
    points: [
        [2, 2],
        [12, 2],
        [12, 9],
        [2, 9]
    ],
    closed: true,
    thickness: 0.24,
    height: 2.7,
    baseHeight: 0,
    zOrder: 0
};

const door: DoorElement = {
    id: `d1`,
    kind: `door`,
    wall: { wallId: `w1`, segment: 0, offset: 2 },
    width: 0.9,
    height: 2.1,
    hinge: `start`,
    swingSide: `right`,
    zOrder: 1
};

const window: WindowElement = {
    id: `win1`,
    kind: `window`,
    wall: { wallId: `w1`, segment: 1, offset: 3 },
    width: 1,
    sillHeight: 0.9,
    height: 1.2,
    zOrder: 2
};

const zone: ZoneElement = {
    id: `z1`,
    kind: `zone`,
    points: [
        [3, 3],
        [6, 3],
        [6, 5],
        [3, 5]
    ],
    label: `Dining`,
    zOrder: 3
};

const lockedFixture: FixtureElement = {
    id: `f1`,
    kind: `fixture`,
    position: [8, 7],
    rotationDeg: 0,
    size: [1, 0.6],
    height: 1,
    baseHeight: 0,
    locked: true,
    zOrder: 4
};

/** Fresh copy per test — the delete cascade mutates through onChange. */
const makeDoc = (): FloorplanDocument => ({
    schemaVersion: 1,
    levels: [
        {
            id: `l1`,
            name: `EG`,
            ordinal: 0,
            elevation: 0,
            background: null,
            elements: [
                structuredClone(wall),
                structuredClone(door),
                structuredClone(window),
                structuredClone(zone),
                structuredClone(lockedFixture)
            ]
        }
    ]
});

/** jsdom has no layout: a stubbed rect makes the viewport pipeline testable
 *  (copied verbatim from FloorplanEditor.test.tsx). */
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

const rows = () => screen.getAllByRole(`option`);
const isSelected = (row: Element) => row.getAttribute(`aria-selected`) === `true`;
const classOf = (el: Element | null) => el?.getAttribute(`class`) ?? ``;

describe(`FloorplanEditor canvas selection`, () => {
    it(`selects a wall when its rendered stroke is clicked`, () => {
        const { container } = render(<FloorplanEditor value={makeDoc()} onChange={vi.fn()} />);
        const stroke = container.querySelector(`[data-fp-kind="wall"] polyline`) as Element;
        fireEvent.pointerDown(stroke, { button: 0, pointerId: 1 });

        expect(rows()[0]).toHaveAttribute(`aria-selected`, `true`);
        // The selected wall grows its four always-on vertex handles.
        expect(container.querySelectorAll(`[data-fp-vertex]`)).toHaveLength(4);
    });

    it(`shift-click toggles an element into and out of the selection`, () => {
        const { container } = render(<FloorplanEditor value={makeDoc()} onChange={vi.fn()} />);
        fireEvent.pointerDown(
            container.querySelector(`[data-fp-kind="wall"] polyline`) as Element,
            {
                button: 0,
                pointerId: 1
            }
        );
        const zonePolygon = container.querySelector(`[data-fp-kind="zone"] polygon`) as Element;

        // Shift-click ADDS the zone → wall + zone selected.
        fireEvent.pointerDown(zonePolygon, { button: 0, pointerId: 1, shiftKey: true });
        expect(rows().filter(isSelected)).toHaveLength(2);

        // Shift-click again REMOVES the zone → back to the wall alone.
        fireEvent.pointerDown(zonePolygon, { button: 0, pointerId: 1, shiftKey: true });
        expect(rows().filter(isSelected)).toHaveLength(1);
        expect(rows()[0]).toHaveAttribute(`aria-selected`, `true`);
    });

    it(`clears the selection on an empty-stage pointerdown`, () => {
        const { container } = render(<FloorplanEditor value={makeDoc()} onChange={vi.fn()} />);
        const svg = stubStageRect();
        fireEvent.pointerDown(
            container.querySelector(`[data-fp-kind="wall"] polyline`) as Element,
            {
                button: 0,
                pointerId: 1
            }
        );
        expect(rows().some(isSelected)).toBe(true);

        // Pressing on the bare svg (an empty hit) drops the selection.
        fireEvent.pointerDown(svg, { button: 0, pointerId: 2, clientX: 400, clientY: 300 });
        fireEvent.pointerUp(svg, { pointerId: 2 });
        expect(rows().some(isSelected)).toBe(false);
        expect(container.querySelectorAll(`[data-fp-vertex]`)).toHaveLength(0);
    });
});

describe(`FloorplanEditor marquee`, () => {
    it(`selects every intersecting unlocked element and skips the locked fixture`, () => {
        const doc = makeDoc();
        const { container } = render(<FloorplanEditor value={doc} onChange={vi.fn()} />);
        const svg = stubStageRect();

        // The literal (100,100)-(700,500) rect from the P2 fixtures maps (with
        // the default fit viewport) to world y∈[15,85], which sits BELOW the
        // near-origin content (y 2..9). A full-height drag covers the workspace.
        const vb = viewBox(svg);
        const toWorld = (cx: number, cy: number): [number, number] => [
            vb.x + (cx / 800) * vb.w,
            vb.y + (cy / 600) * vb.h
        ];
        // Compute the expected hit set exactly as the component will.
        const worldRect = normalizeRect(toWorld(100, 10), toWorld(700, 590));
        expect(new Set(marqueeSelect(worldRect, doc.levels[0].elements))).toEqual(
            new Set([`w1`, `d1`, `win1`, `z1`])
        );

        fireEvent.pointerDown(svg, { button: 0, pointerId: 5, clientX: 100, clientY: 10 });
        fireEvent.pointerMove(svg, { pointerId: 5, clientX: 700, clientY: 590 });
        // The rubber-band rectangle is visible mid-drag.
        expect(container.querySelector(`[data-fp-layer="marquee"]`)).not.toBeNull();
        fireEvent.pointerUp(svg, { pointerId: 5, clientX: 700, clientY: 590 });

        expect(container.querySelector(`[data-fp-layer="marquee"]`)).toBeNull();
        const [wallRow, doorRow, windowRow, zoneRow, fixtureRow] = rows();
        expect(wallRow).toHaveAttribute(`aria-selected`, `true`);
        expect(doorRow).toHaveAttribute(`aria-selected`, `true`);
        expect(windowRow).toHaveAttribute(`aria-selected`, `true`);
        expect(zoneRow).toHaveAttribute(`aria-selected`, `true`);
        expect(fixtureRow).toHaveAttribute(`aria-selected`, `false`);
    });
});

describe(`FloorplanEditor panel`, () => {
    // A stateful host that feeds onChange back into `value`, so the delete
    // cascade actually re-renders the panel (controlled-component contract).
    const Harness = ({
        onChange
    }: {
        onChange: (next: FloorplanDocument, change: FloorplanChange) => void;
    }) => {
        const [value, setValue] = useState<FloorplanDocument>(makeDoc);
        return (
            <FloorplanEditor
                value={value}
                onChange={(next, change) => {
                    setValue(next);
                    onChange(next, change);
                }}
            />
        );
    };

    it(`selects via a row click and deletes a wall with its opening cascade`, () => {
        const onChange = vi.fn();
        render(<Harness onChange={onChange} />);

        // Row click selects the wall.
        fireEvent.click(screen.getByRole(`button`, { name: `Wall 1` }));
        expect(rows()[0]).toHaveAttribute(`aria-selected`, `true`);

        // Deleting the wall cascades its door + window in a single change.
        fireEvent.click(screen.getByLabelText(`Delete Wall 1`));
        expect(onChange).toHaveBeenCalledTimes(1);
        const change = onChange.mock.calls[0][1] as FloorplanChange;
        expect(change.type).toBe(`element-remove`);
        if (change.type !== `element-remove`) throw new Error(`expected element-remove`);
        expect(change.elementIds).toHaveLength(3);
        expect([...change.elementIds].sort()).toEqual([`d1`, `w1`, `win1`]);

        // Only the zone and the fixture survive on the level.
        const survivors = rows();
        expect(survivors).toHaveLength(2);
        expect(screen.getByRole(`button`, { name: `Dining` })).toBeInTheDocument();
        expect(screen.getByRole(`button`, { name: `Fixture 1` })).toBeInTheDocument();
    });

    it(`does not delete while readOnly`, () => {
        const onChange = vi.fn();
        render(<FloorplanEditor value={makeDoc()} onChange={onChange} readOnly />);
        expect(screen.getByTestId(`fp-elements-panel`)).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText(`Delete Wall 1`));
        expect(onChange).not.toHaveBeenCalled();
        expect(rows()).toHaveLength(5);
    });
});

describe(`FloorplanEditor hover sync`, () => {
    it(`mirrors a canvas hover onto the matching panel row`, () => {
        const { container } = render(<FloorplanEditor value={makeDoc()} onChange={vi.fn()} />);
        const zonePolygon = container.querySelector(`[data-fp-kind="zone"] polygon`) as Element;

        fireEvent.pointerMove(zonePolygon);
        // The unselected, hovered row carries the faint hover background.
        expect(classOf(rows()[3])).toContain(`bg-secondary/50`);
    });

    it(`mirrors a panel-row hover onto the matching canvas shape`, async () => {
        const { container } = render(<FloorplanEditor value={makeDoc()} onChange={vi.fn()} />);
        const zonePolygon = () =>
            container.querySelector(`[data-fp-kind="zone"] polygon`) as Element;
        expect(classOf(zonePolygon())).toContain(`fill-secondary/40`);

        await userEvent.hover(rows()[3]);
        expect(classOf(zonePolygon())).toContain(`fill-secondary/60`);
    });
});

describe(`FloorplanEditor selection prune`, () => {
    // When the host drops a selected element from `value`, the editor must
    // prune it from the selection (and its handles) without crashing.
    const PruneHarness = () => {
        const [value, setValue] = useState<FloorplanDocument>(makeDoc);
        const dropWall = () =>
            setValue((v) => ({
                ...v,
                levels: v.levels.map((l) => ({
                    ...l,
                    elements: l.elements.filter((e) => ![`w1`, `d1`, `win1`].includes(e.id))
                }))
            }));
        return (
            <>
                <button data-testid={`drop-wall`} onClick={dropWall}>
                    drop
                </button>
                <FloorplanEditor value={value} onChange={vi.fn()} />
            </>
        );
    };

    it(`prunes handles when the selected element leaves the document`, () => {
        const { container } = render(<PruneHarness />);
        fireEvent.pointerDown(
            container.querySelector(`[data-fp-kind="wall"] polyline`) as Element,
            {
                button: 0,
                pointerId: 1
            }
        );
        expect(container.querySelectorAll(`[data-fp-vertex]`)).toHaveLength(4);

        fireEvent.click(screen.getByTestId(`drop-wall`));
        expect(container.querySelectorAll(`[data-fp-vertex]`)).toHaveLength(0);
        // Still mounted, still renders the remaining rows.
        expect(screen.getByTestId(`floorplan-stage`)).toBeInTheDocument();
        expect(rows()).toHaveLength(2);
    });
});
