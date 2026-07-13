/** Selection chrome: ALWAYS-visible vertex handles on selected elements (the
 *  user requirement — corner points stay marked whatever tool is active),
 *  plus an anchor handle for selected openings. Handle sizes are screen-
 *  constant. Pointer events on handles only make sense in the select tool;
 *  the parent toggles `interactive`. */

import type { FloorplanElement, OpeningElement, WallElement } from "../types";
import { VERTEX_HANDLE_RADIUS_PX, VERTEX_HIT_RADIUS_PX } from "../constants";
import { isOpening } from "../document";
import { getOpeningPlacement } from "../geometry/wallGeometry";

export const HandlesLayer = ({
    elements,
    selectedIds,
    pxPerMetre,
    interactive
}: {
    elements: readonly FloorplanElement[];
    selectedIds: ReadonlySet<string>;
    pxPerMetre: number;
    interactive: boolean;
}) => {
    const scale = Math.max(pxPerMetre, 1e-6);
    const r = VERTEX_HANDLE_RADIUS_PX / scale;
    const hitR = VERTEX_HIT_RADIUS_PX / scale;
    const hairline = 1 / scale;
    const walls = new Map(
        elements.filter((e): e is WallElement => e.kind === `wall`).map((w) => [w.id, w])
    );

    return (
        <g data-fp-layer={`handles`} className={interactive ? `` : `pointer-events-none`}>
            {elements.map((element) => {
                if (!selectedIds.has(element.id) || element.hidden) return null;
                if (`points` in element) {
                    return element.points.map((p, i) => (
                        <g
                            key={`${element.id}:${i}`}
                            data-fp-vertex={i}
                            data-fp-element={element.id}
                        >
                            {/* Generous invisible hit disc under the visible dot. */}
                            <circle cx={p[0]} cy={p[1]} r={hitR} className={`fill-transparent`} />
                            <circle
                                cx={p[0]}
                                cy={p[1]}
                                r={r}
                                className={`fill-primary stroke-background`}
                                strokeWidth={hairline}
                            />
                        </g>
                    ));
                }
                if (isOpening(element)) {
                    const wall = walls.get((element as OpeningElement).wall.wallId);
                    if (!wall) return null;
                    const placement = getOpeningPlacement(wall, element as OpeningElement);
                    return (
                        <g
                            key={element.id}
                            data-fp-opening-handle={element.id}
                            data-fp-element={element.id}
                        >
                            <circle
                                cx={placement.center[0]}
                                cy={placement.center[1]}
                                r={hitR}
                                className={`fill-transparent`}
                            />
                            <circle
                                cx={placement.center[0]}
                                cy={placement.center[1]}
                                r={r * 1.1}
                                className={`fill-background stroke-primary`}
                                strokeWidth={hairline * 1.5}
                            />
                        </g>
                    );
                }
                return null;
            })}
        </g>
    );
};
