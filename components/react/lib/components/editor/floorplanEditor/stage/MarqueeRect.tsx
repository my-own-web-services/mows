/** The rubber-band selection rectangle. */

import type { Vec2 } from "../types";

export const MarqueeRect = ({
    start,
    current,
    pxPerMetre
}: {
    start: Vec2;
    current: Vec2;
    pxPerMetre: number;
}) => {
    const hairline = 1 / Math.max(pxPerMetre, 1e-6);
    return (
        <rect
            data-fp-layer={`marquee`}
            x={Math.min(start[0], current[0])}
            y={Math.min(start[1], current[1])}
            width={Math.abs(current[0] - start[0])}
            height={Math.abs(current[1] - start[1])}
            className={`fill-primary/10 stroke-primary pointer-events-none`}
            strokeWidth={hairline}
            strokeDasharray={`${hairline * 4} ${hairline * 3}`}
        />
    );
};
