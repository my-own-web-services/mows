/** SVG renderers for every element kind, in metre coordinates. Shapes carry
 *  `data-fp-element` so the stage-level event router can resolve hits from
 *  `e.target.closest(...)` — the shapes themselves stay presentational.
 *  Walls render their centreline minus openings (`computeWallSolidRuns`), so
 *  doors and windows appear as real gaps with the classic plan glyphs. */

import { memo } from "react";

import type {
    CustomElement,
    CustomElementDefinition,
    FixtureElement,
    OpeningElement,
    StairsElement,
    Vec2,
    WallElement,
    ZoneElement
} from "../types";
import { computeWallSolidRuns, getOpeningPlacement } from "../geometry/wallGeometry";

const pointsAttr = (points: readonly Vec2[]) => points.map((p) => `${p[0]},${p[1]}`).join(` `);

/** Minimum on-screen catch width so hairline geometry stays clickable. */
const hitWidth = (thicknessM: number, pxPerMetre: number) =>
    Math.max(thicknessM, 10 / Math.max(pxPerMetre, 1e-6));

const strokeClass = (selected: boolean, hovered: boolean) =>
    selected ? `stroke-primary` : hovered ? `stroke-foreground` : `stroke-foreground/75`;

export const WallShape = memo(
    ({
        wall,
        openings,
        selected,
        hovered,
        pxPerMetre
    }: {
        wall: WallElement;
        openings: readonly OpeningElement[];
        selected: boolean;
        hovered: boolean;
        pxPerMetre: number;
    }) => {
        const runs = computeWallSolidRuns(wall, openings);
        const catchAll = wall.closed ? [...wall.points, wall.points[0]] : wall.points;
        return (
            <g data-fp-element={wall.id} data-fp-kind={`wall`}>
                {/* Invisible catch stroke along the FULL centreline (incl. gaps) so
                thin walls stay clickable at any zoom. */}
                <polyline
                    points={pointsAttr(catchAll)}
                    className={`fill-none stroke-transparent`}
                    strokeWidth={hitWidth(wall.thickness, pxPerMetre)}
                />
                {runs.map((run, i) =>
                    run.closed ? (
                        <polygon
                            key={i}
                            points={pointsAttr(run.points)}
                            className={`fill-none ${strokeClass(selected, hovered)}`}
                            strokeWidth={wall.thickness}
                            strokeLinejoin={`round`}
                        />
                    ) : (
                        <polyline
                            key={i}
                            points={pointsAttr(run.points)}
                            className={`fill-none ${strokeClass(selected, hovered)}`}
                            strokeWidth={wall.thickness}
                            strokeLinejoin={`round`}
                            strokeLinecap={`butt`}
                        />
                    )
                )}
            </g>
        );
    }
);

const rotateVec = (v: Vec2, sign: 1 | -1): Vec2 => (sign === -1 ? [v[1], -v[0]] : [-v[1], v[0]]);

export const OpeningShape = memo(
    ({
        opening,
        wall,
        selected,
        hovered,
        pxPerMetre,
        invalidTitle
    }: {
        opening: OpeningElement;
        wall: WallElement;
        selected: boolean;
        hovered: boolean;
        pxPerMetre: number;
        invalidTitle: string;
    }) => {
        const placement = getOpeningPlacement(wall, opening);
        const hairline = 1.5 / Math.max(pxPerMetre, 1e-6);
        const cls = strokeClass(selected, hovered);

        if (!placement.valid) {
            // Preserved-but-unplaceable: warning glyph, the wall stays solid here.
            const r = 6 / Math.max(pxPerMetre, 1e-6);
            return (
                <g data-fp-element={opening.id} data-fp-kind={opening.kind}>
                    <title>{invalidTitle}</title>
                    <circle
                        cx={placement.center[0]}
                        cy={placement.center[1]}
                        r={r}
                        className={`fill-destructive/20 stroke-destructive`}
                        strokeWidth={hairline}
                    />
                </g>
            );
        }

        const [sx, sy] = placement.start;
        const [ex, ey] = placement.end;
        const length = Math.hypot(ex - sx, ey - sy);
        const d: Vec2 = length > 0 ? [(ex - sx) / length, (ey - sy) / length] : [1, 0];

        const catchStroke = (
            <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                className={`stroke-transparent`}
                strokeWidth={hitWidth(wall.thickness, pxPerMetre)}
            />
        );

        if (opening.kind === `window`) {
            // Two glazing lines along the gap plus jamb ticks across the wall.
            const n = rotateVec(d, 1);
            const off = wall.thickness / 4;
            const tick = wall.thickness / 2;
            return (
                <g data-fp-element={opening.id} data-fp-kind={`window`}>
                    {catchStroke}
                    {[off, -off].map((o) => (
                        <line
                            key={o}
                            x1={sx + n[0] * o}
                            y1={sy + n[1] * o}
                            x2={ex + n[0] * o}
                            y2={ey + n[1] * o}
                            className={cls}
                            strokeWidth={hairline}
                        />
                    ))}
                    {[placement.start, placement.end].map((p, i) => (
                        <line
                            key={i}
                            x1={p[0] + n[0] * tick}
                            y1={p[1] + n[1] * tick}
                            x2={p[0] - n[0] * tick}
                            y2={p[1] - n[1] * tick}
                            className={cls}
                            strokeWidth={hairline}
                        />
                    ))}
                </g>
            );
        }

        // Door: leaf line from the hinge jamb plus the quarter-circle swing arc.
        const door = opening;
        const hingePoint = door.hinge === `start` ? placement.start : placement.end;
        const otherJamb = door.hinge === `start` ? placement.end : placement.start;
        const n = rotateVec(d, door.swingSide === `left` ? -1 : 1);
        const leafEnd: Vec2 = [
            hingePoint[0] + n[0] * placement.width,
            hingePoint[1] + n[1] * placement.width
        ];
        const toJamb: Vec2 = [otherJamb[0] - hingePoint[0], otherJamb[1] - hingePoint[1]];
        const toLeaf: Vec2 = [leafEnd[0] - hingePoint[0], leafEnd[1] - hingePoint[1]];
        const sweep = toJamb[0] * toLeaf[1] - toJamb[1] * toLeaf[0] > 0 ? 1 : 0;

        return (
            <g data-fp-element={opening.id} data-fp-kind={`door`}>
                {catchStroke}
                <line
                    x1={hingePoint[0]}
                    y1={hingePoint[1]}
                    x2={leafEnd[0]}
                    y2={leafEnd[1]}
                    className={cls}
                    strokeWidth={hairline * 1.5}
                />
                <path
                    d={`M ${otherJamb[0]} ${otherJamb[1]} A ${placement.width} ${placement.width} 0 0 ${sweep} ${leafEnd[0]} ${leafEnd[1]}`}
                    className={`fill-none ${selected ? `stroke-primary/70` : `stroke-foreground/40`}`}
                    strokeWidth={hairline}
                    strokeDasharray={`${hairline * 3} ${hairline * 2}`}
                />
            </g>
        );
    }
);

export const ZoneShape = memo(
    ({
        zone,
        selected,
        hovered,
        pxPerMetre
    }: {
        zone: ZoneElement;
        selected: boolean;
        hovered: boolean;
        pxPerMetre: number;
    }) => {
        const hairline = 1.5 / Math.max(pxPerMetre, 1e-6);
        const cx = zone.points.reduce((s, p) => s + p[0], 0) / zone.points.length;
        const cy = zone.points.reduce((s, p) => s + p[1], 0) / zone.points.length;
        return (
            <g data-fp-element={zone.id} data-fp-kind={`zone`}>
                <polygon
                    points={pointsAttr(zone.points)}
                    className={`${selected ? `fill-primary/15 stroke-primary` : hovered ? `fill-secondary/60 stroke-foreground/60` : `fill-secondary/40 stroke-foreground/40`}`}
                    strokeWidth={hairline}
                    strokeDasharray={`${hairline * 4} ${hairline * 3}`}
                />
                {zone.label && (
                    <text
                        x={cx}
                        y={cy}
                        textAnchor={`middle`}
                        dominantBaseline={`central`}
                        className={`fill-muted-foreground pointer-events-none uppercase`}
                        fontSize={11 / Math.max(pxPerMetre, 1e-6)}
                        letterSpacing={2 / Math.max(pxPerMetre, 1e-6)}
                    >
                        {zone.label}
                    </text>
                )}
            </g>
        );
    }
);

export const StairsShape = memo(
    ({
        stairs,
        selected,
        hovered,
        pxPerMetre
    }: {
        stairs: StairsElement;
        selected: boolean;
        hovered: boolean;
        pxPerMetre: number;
    }) => {
        const hairline = 1.5 / Math.max(pxPerMetre, 1e-6);
        const cx = stairs.points.reduce((s, p) => s + p[0], 0) / stairs.points.length;
        const cy = stairs.points.reduce((s, p) => s + p[1], 0) / stairs.points.length;
        const rad = (stairs.directionDeg * Math.PI) / 180;
        const span = Math.sqrt(
            stairs.points.reduce((s, p) => Math.max(s, (p[0] - cx) ** 2 + (p[1] - cy) ** 2), 0)
        );
        const ax = Math.cos(rad) * span * 0.7;
        const ay = Math.sin(rad) * span * 0.7;
        return (
            <g data-fp-element={stairs.id} data-fp-kind={`stairs`}>
                <polygon
                    points={pointsAttr(stairs.points)}
                    className={`${selected ? `fill-primary/15 stroke-primary` : hovered ? `fill-secondary/70 stroke-foreground/70` : `fill-secondary/50 stroke-foreground/50`}`}
                    strokeWidth={hairline}
                />
                {/* Ascent arrow. */}
                <line
                    x1={cx - ax}
                    y1={cy - ay}
                    x2={cx + ax}
                    y2={cy + ay}
                    className={`stroke-foreground/60`}
                    strokeWidth={hairline}
                />
                <polygon
                    points={pointsAttr([
                        [cx + ax, cy + ay],
                        [cx + ax * 0.7 - ay * 0.15, cy + ay * 0.7 + ax * 0.15],
                        [cx + ax * 0.7 + ay * 0.15, cy + ay * 0.7 - ax * 0.15]
                    ])}
                    className={`fill-foreground/60`}
                />
            </g>
        );
    }
);

export const FixtureShape = memo(
    ({
        fixture,
        selected,
        hovered,
        pxPerMetre
    }: {
        fixture: FixtureElement;
        selected: boolean;
        hovered: boolean;
        pxPerMetre: number;
    }) => {
        const hairline = 1.5 / Math.max(pxPerMetre, 1e-6);
        const [w, d] = fixture.size;
        return (
            <g
                data-fp-element={fixture.id}
                data-fp-kind={`fixture`}
                transform={`translate(${fixture.position[0]} ${fixture.position[1]}) rotate(${fixture.rotationDeg})`}
            >
                <rect
                    x={-w / 2}
                    y={-d / 2}
                    width={w}
                    height={d}
                    rx={Math.min(w, d) * 0.08}
                    className={`${selected ? `fill-primary/15 stroke-primary` : hovered ? `fill-muted stroke-foreground/70` : `fill-muted/60 stroke-foreground/50`}`}
                    strokeWidth={hairline}
                />
            </g>
        );
    }
);

export const CustomShape = memo(
    ({
        element,
        definition,
        selected,
        pxPerMetre
    }: {
        element: CustomElement;
        definition: CustomElementDefinition | undefined;
        selected: boolean;
        pxPerMetre: number;
    }) => {
        const hairline = 1.5 / Math.max(pxPerMetre, 1e-6);
        const size = element.size ?? definition?.defaultSize ?? ([0.6, 0.6] as Vec2);
        return (
            <g
                data-fp-element={element.id}
                data-fp-kind={`custom`}
                transform={`translate(${element.position[0]} ${element.position[1]}) rotate(${element.rotationDeg})`}
            >
                {definition ? (
                    definition.render({ element, props: element.props, selected, pxPerMetre })
                ) : (
                    // Unregistered kind: placeholder box, data preserved untouched.
                    <>
                        <rect
                            x={-size[0] / 2}
                            y={-size[1] / 2}
                            width={size[0]}
                            height={size[1]}
                            className={`fill-muted/40 ${selected ? `stroke-primary` : `stroke-foreground/40`}`}
                            strokeWidth={hairline}
                            strokeDasharray={`${hairline * 3} ${hairline * 2}`}
                        />
                        <text
                            textAnchor={`middle`}
                            dominantBaseline={`central`}
                            className={`fill-muted-foreground pointer-events-none`}
                            fontSize={10 / Math.max(pxPerMetre, 1e-6)}
                        >
                            {element.customKind}
                        </text>
                    </>
                )}
            </g>
        );
    }
);
