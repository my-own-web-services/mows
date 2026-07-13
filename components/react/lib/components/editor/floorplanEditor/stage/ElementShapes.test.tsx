/** Structural render tests for the per-kind SVG shape renderers and the
 *  selection chrome / hit-router that sit around them. These assert the DOM a
 *  shape produces (runs, glyphs, transforms, handles) rather than pixels, so
 *  the plan glyphs (door swing arc, hinge jamb, wall gaps) stay pinned. */

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type {
    CustomElement,
    CustomElementDefinition,
    DoorElement,
    FixtureElement,
    WallElement,
    WindowElement,
    ZoneElement
} from "../types";
import { getOpeningPlacement } from "../geometry/wallGeometry";
import { CustomShape, FixtureShape, OpeningShape, WallShape, ZoneShape } from "./ElementShapes";
import { HandlesLayer } from "./HandlesLayer";
import { hitTargetFromEvent } from "./hitTargetFromEvent";

/** A closed 10 m × 7 m room shell, the shared wall fixture. */
const makeWall = (overrides: Partial<WallElement> = {}): WallElement => ({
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
    zOrder: 0,
    ...overrides
});

const makeDoor = (overrides: Partial<DoorElement> = {}): DoorElement => ({
    id: `d1`,
    kind: `door`,
    wall: { wallId: `w1`, segment: 0, offset: 2 },
    width: 0.9,
    height: 2.1,
    hinge: `start`,
    swingSide: `right`,
    zOrder: 1,
    ...overrides
});

const makeWindow = (overrides: Partial<WindowElement> = {}): WindowElement => ({
    id: `win1`,
    kind: `window`,
    wall: { wallId: `w1`, segment: 1, offset: 3 },
    width: 1,
    sillHeight: 0.9,
    height: 1.2,
    zOrder: 2,
    ...overrides
});

const PX_PER_METRE = 40;

/** Wrap SVG-only shapes in a host <svg> so jsdom parses them in the SVG NS. */
const renderSvg = (node: React.ReactNode) => render(<svg>{node}</svg>);

const classOf = (el: Element | null) => el?.getAttribute(`class`) ?? ``;
const isTransparent = (el: Element) => classOf(el).includes(`stroke-transparent`);

describe(`WallShape`, () => {
    it(`renders 2 visible runs + 1 catch stroke when door and window carve gaps`, () => {
        const wall = makeWall();
        const { container } = renderSvg(
            <WallShape
                wall={wall}
                openings={[makeDoor(), makeWindow()]}
                selected={false}
                hovered={false}
                pxPerMetre={PX_PER_METRE}
            />
        );
        const group = container.querySelector(`[data-fp-kind="wall"]`) as Element;
        const strokes = [...group.querySelectorAll(`polyline, polygon`)];
        const visible = strokes.filter((n) => !isTransparent(n));
        const catches = strokes.filter(isTransparent);

        expect(visible).toHaveLength(2);
        expect(catches).toHaveLength(1);
        // The catch stroke spans the FULL centreline; only the visible runs are gapped.
        expect(catches[0].tagName.toLowerCase()).toBe(`polyline`);
        for (const run of visible) {
            expect(Number(run.getAttribute(`stroke-width`))).toBeCloseTo(wall.thickness, 6);
        }
    });

    it(`renders a single closed <polygon> ring when the wall has no openings`, () => {
        const { container } = renderSvg(
            <WallShape
                wall={makeWall()}
                openings={[]}
                selected={false}
                hovered={false}
                pxPerMetre={PX_PER_METRE}
            />
        );
        const group = container.querySelector(`[data-fp-kind="wall"]`) as Element;
        const visible = [...group.querySelectorAll(`polyline, polygon`)].filter(
            (n) => !isTransparent(n)
        );
        expect(visible).toHaveLength(1);
        expect(visible[0].tagName.toLowerCase()).toBe(`polygon`);
    });
});

/** Whitespace-tokenised path data: `M ox oy A rx ry xrot large sweep lx ly`. */
const pathTokens = (d: string) => d.trim().split(/\s+/);

describe(`OpeningShape — door`, () => {
    it(`draws the swing arc from the non-hinge jamb and a leaf line`, () => {
        const wall = makeWall();
        const door = makeDoor({ hinge: `start` });
        const placement = getOpeningPlacement(wall, door);
        const nonHingeJamb = door.hinge === `start` ? placement.end : placement.start;

        const { container } = renderSvg(
            <OpeningShape
                opening={door}
                wall={wall}
                selected={false}
                hovered={false}
                pxPerMetre={PX_PER_METRE}
                invalidTitle={`unused`}
            />
        );

        const leaf = [...container.querySelectorAll(`line`)].filter((n) => !isTransparent(n));
        expect(leaf).toHaveLength(1);

        const path = container.querySelector(`path`) as SVGPathElement;
        const tokens = pathTokens(path.getAttribute(`d`) as string);
        expect(tokens[0]).toBe(`M`);
        expect(Number(tokens[1])).toBeCloseTo(nonHingeJamb[0], 6);
        expect(Number(tokens[2])).toBeCloseTo(nonHingeJamb[1], 6);
    });

    it(`flips the arc sweep flag when swingSide flips`, () => {
        const wall = makeWall();
        const sweepFor = (swingSide: DoorElement[`swingSide`]) => {
            const { container } = renderSvg(
                <OpeningShape
                    opening={makeDoor({ swingSide })}
                    wall={wall}
                    selected={false}
                    hovered={false}
                    pxPerMetre={PX_PER_METRE}
                    invalidTitle={`unused`}
                />
            );
            const d = (container.querySelector(`path`) as SVGPathElement).getAttribute(
                `d`
            ) as string;
            return pathTokens(d)[8];
        };
        expect(sweepFor(`right`)).not.toBe(sweepFor(`left`));
    });

    it(`moves the leaf line's origin to the other jamb when the hinge flips`, () => {
        const wall = makeWall();
        const leafOrigin = (hinge: DoorElement[`hinge`]) => {
            const { container } = renderSvg(
                <OpeningShape
                    opening={makeDoor({ hinge })}
                    wall={wall}
                    selected={false}
                    hovered={false}
                    pxPerMetre={PX_PER_METRE}
                    invalidTitle={`unused`}
                />
            );
            const leaf = [...container.querySelectorAll(`line`)].find((n) => !isTransparent(n));
            return [Number(leaf?.getAttribute(`x1`)), Number(leaf?.getAttribute(`y1`))];
        };
        const placement = getOpeningPlacement(wall, makeDoor());
        const [sx] = leafOrigin(`start`);
        const [ex] = leafOrigin(`end`);
        expect(sx).toBeCloseTo(placement.start[0], 6);
        expect(ex).toBeCloseTo(placement.end[0], 6);
        expect(sx).not.toBeCloseTo(ex, 6);
    });
});

describe(`OpeningShape — invalid`, () => {
    it(`shows the warning glyph + title and no leaf line when the opening does not fit`, () => {
        const wall = makeWall();
        // 20 m opening on a 10 m segment can never be placed.
        const door = makeDoor({ width: 20 });
        expect(getOpeningPlacement(wall, door).valid).toBe(false);

        const { container } = renderSvg(
            <OpeningShape
                opening={door}
                wall={wall}
                selected={false}
                hovered={false}
                pxPerMetre={PX_PER_METRE}
                invalidTitle={`Does not fit its wall segment`}
            />
        );
        const circle = container.querySelector(`circle`) as SVGCircleElement;
        expect(classOf(circle)).toContain(`stroke-destructive`);
        expect(container.querySelector(`title`)?.textContent).toBe(`Does not fit its wall segment`);
        expect(container.querySelectorAll(`line`)).toHaveLength(0);
    });
});

describe(`ZoneShape`, () => {
    it(`renders its label text`, () => {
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
            zOrder: 0
        };
        const { getByText } = renderSvg(
            <ZoneShape zone={zone} selected={false} hovered={false} pxPerMetre={PX_PER_METRE} />
        );
        expect(getByText(`Dining`)).toBeInTheDocument();
    });
});

describe(`FixtureShape`, () => {
    it(`applies translate + rotate in the group transform`, () => {
        const fixture: FixtureElement = {
            id: `f1`,
            kind: `fixture`,
            position: [5, 6],
            rotationDeg: 30,
            size: [1, 0.6],
            height: 1,
            baseHeight: 0,
            zOrder: 0
        };
        const { container } = renderSvg(
            <FixtureShape
                fixture={fixture}
                selected={false}
                hovered={false}
                pxPerMetre={PX_PER_METRE}
            />
        );
        const transform = container
            .querySelector(`[data-fp-kind="fixture"]`)
            ?.getAttribute(`transform`) as string;
        expect(transform).toContain(`translate(5 6)`);
        expect(transform).toContain(`rotate(30)`);
    });
});

describe(`CustomShape`, () => {
    const makeCustom = (overrides: Partial<CustomElement> = {}): CustomElement => ({
        id: `c1`,
        kind: `custom`,
        customKind: `table`,
        position: [1, 1],
        rotationDeg: 0,
        props: {},
        zOrder: 0,
        ...overrides
    });

    it(`delegates to a registered definition's render()`, () => {
        const definition: CustomElementDefinition = {
            id: `table`,
            label: `Table`,
            icon: null,
            defaultProps: {},
            render: () => <circle data-testid={`custom-node`} r={1} />
        };
        const { getByTestId } = renderSvg(
            <CustomShape
                element={makeCustom()}
                definition={definition}
                selected={false}
                pxPerMetre={PX_PER_METRE}
            />
        );
        expect(getByTestId(`custom-node`)).toBeInTheDocument();
    });

    it(`renders the dashed placeholder + customKind for an unregistered kind`, () => {
        const { container, getByText } = renderSvg(
            <CustomShape
                element={makeCustom({ customKind: `mystery` })}
                definition={undefined}
                selected={false}
                pxPerMetre={PX_PER_METRE}
            />
        );
        const rect = container.querySelector(`rect`) as SVGRectElement;
        expect(rect.getAttribute(`stroke-dasharray`)).toBeTruthy();
        expect(getByText(`mystery`)).toBeInTheDocument();
    });
});

describe(`HandlesLayer`, () => {
    it(`renders one vertex group (dot + hit disc) per vertex of a selected wall`, () => {
        const wall = makeWall();
        const { container } = renderSvg(
            <HandlesLayer
                elements={[wall]}
                selectedIds={new Set([wall.id])}
                pxPerMetre={PX_PER_METRE}
                interactive
            />
        );
        const vertices = [...container.querySelectorAll(`[data-fp-vertex]`)];
        expect(vertices).toHaveLength(wall.points.length);
        const circles = vertices[0].querySelectorAll(`circle`);
        expect(circles).toHaveLength(2);
        expect(classOf(circles[0])).toContain(`fill-transparent`);
        expect(classOf(circles[1])).toContain(`fill-primary`);
    });

    it(`renders an opening handle for a selected door`, () => {
        const wall = makeWall();
        const door = makeDoor();
        const { container } = renderSvg(
            <HandlesLayer
                elements={[wall, door]}
                selectedIds={new Set([door.id])}
                pxPerMetre={PX_PER_METRE}
                interactive
            />
        );
        const handles = container.querySelectorAll(`[data-fp-opening-handle]`);
        expect(handles).toHaveLength(1);
        expect(handles[0].getAttribute(`data-fp-opening-handle`)).toBe(door.id);
    });

    it(`disables pointer events on the root group when not interactive`, () => {
        const wall = makeWall();
        const { container } = renderSvg(
            <HandlesLayer
                elements={[wall]}
                selectedIds={new Set([wall.id])}
                pxPerMetre={PX_PER_METRE}
                interactive={false}
            />
        );
        const root = container.querySelector(`[data-fp-layer="handles"]`) as Element;
        expect(classOf(root)).toContain(`pointer-events-none`);
    });
});

describe(`hitTargetFromEvent`, () => {
    // Paint order IS priority: vertex > opening-handle > element > empty. A tiny
    // hand-built DOM lets us drive `closest()` from concrete event targets.
    const root = document.createElement(`div`);
    root.innerHTML = `
        <svg>
            <g data-fp-element="wall1" data-fp-kind="wall">
                <circle id="on-element"></circle>
                <g data-fp-opening-handle="op1" data-fp-element="op1">
                    <circle id="on-handle"></circle>
                </g>
                <g data-fp-vertex="3" data-fp-element="vtx1">
                    <circle id="on-vertex"></circle>
                </g>
                <g data-fp-opening-handle="op2" data-fp-element="op2">
                    <g data-fp-vertex="0" data-fp-element="vtx2">
                        <circle id="on-nested"></circle>
                    </g>
                </g>
            </g>
            <rect id="on-empty"></rect>
        </svg>
    `;
    const at = (id: string) => hitTargetFromEvent(root.querySelector(`#${id}`));

    it(`resolves a vertex first`, () => {
        expect(at(`on-vertex`)).toEqual({ kind: `vertex`, id: `vtx1`, vertexIndex: 3 });
    });

    it(`resolves an opening handle when there is no vertex ancestor`, () => {
        expect(at(`on-handle`)).toEqual({ kind: `opening-handle`, id: `op1` });
    });

    it(`resolves the element when there is neither vertex nor handle ancestor`, () => {
        expect(at(`on-element`)).toEqual({ kind: `element`, id: `wall1` });
    });

    it(`prefers a vertex over an enclosing opening handle`, () => {
        expect(at(`on-nested`)).toEqual({ kind: `vertex`, id: `vtx2`, vertexIndex: 0 });
    });

    it(`resolves empty for a target with no fp ancestor and for null`, () => {
        expect(at(`on-empty`)).toEqual({ kind: `empty` });
        expect(hitTargetFromEvent(null)).toEqual({ kind: `empty` });
    });
});
