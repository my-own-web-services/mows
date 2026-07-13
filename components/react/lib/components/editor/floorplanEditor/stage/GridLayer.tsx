/** The snap grid + workspace border. Minor lines fade out when they get too
 *  dense (spacing threshold lives in `geometry/gridLines`). Strokes scale with
 *  the viewport so lines stay hairline-thin on screen at every zoom. */

import { computeGridLines } from "../geometry/gridLines";
import type { Viewport, WorkspaceBounds } from "../geometry/transform";

export const GridLayer = ({
    viewport,
    workspace,
    pxPerMetre,
    minorStep,
    majorStep
}: {
    viewport: Viewport;
    workspace: WorkspaceBounds;
    pxPerMetre: number;
    minorStep: number;
    majorStep: number;
}) => {
    const lines = computeGridLines(viewport, workspace, pxPerMetre, minorStep, majorStep);
    if (!lines.extent) return null;
    const { minX, minY, maxX, maxY } = lines.extent;
    const hairline = 1 / Math.max(pxPerMetre, 1e-6);

    return (
        <g aria-hidden={`true`} data-fp-layer={`grid`}>
            {lines.minor.xs.map((x) => (
                <line
                    key={`mx${x}`}
                    x1={x}
                    y1={minY}
                    x2={x}
                    y2={maxY}
                    className={`stroke-border/30`}
                    strokeWidth={hairline}
                />
            ))}
            {lines.minor.ys.map((y) => (
                <line
                    key={`my${y}`}
                    x1={minX}
                    y1={y}
                    x2={maxX}
                    y2={y}
                    className={`stroke-border/30`}
                    strokeWidth={hairline}
                />
            ))}
            {lines.major.xs.map((x) => (
                <line
                    key={`Mx${x}`}
                    x1={x}
                    y1={minY}
                    x2={x}
                    y2={maxY}
                    className={`stroke-border/60`}
                    strokeWidth={hairline}
                />
            ))}
            {lines.major.ys.map((y) => (
                <line
                    key={`My${y}`}
                    x1={minX}
                    y1={y}
                    x2={maxX}
                    y2={y}
                    className={`stroke-border/60`}
                    strokeWidth={hairline}
                />
            ))}
            <rect
                x={workspace.minX}
                y={workspace.minY}
                width={workspace.maxX - workspace.minX}
                height={workspace.maxY - workspace.minY}
                className={`fill-none stroke-border`}
                strokeWidth={hairline * 1.5}
            />
        </g>
    );
};
