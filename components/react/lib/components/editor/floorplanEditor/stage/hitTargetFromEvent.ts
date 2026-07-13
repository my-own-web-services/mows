/** Resolve what the pointer is over from the DOM: paint order IS hit priority
 *  (handles render above elements), so `closest()` on the event target gives
 *  vertex > opening handle > element > empty with zero manual z-sorting. */

import type { HitTarget } from "../editorTypes";

export const hitTargetFromEvent = (target: EventTarget | null): HitTarget => {
    if (!(target instanceof Element)) return { kind: `empty` };
    const vertexNode = target.closest(`[data-fp-vertex]`);
    if (vertexNode) {
        return {
            kind: `vertex`,
            id: vertexNode.getAttribute(`data-fp-element`) as string,
            vertexIndex: Number(vertexNode.getAttribute(`data-fp-vertex`))
        };
    }
    const handleNode = target.closest(`[data-fp-opening-handle]`);
    if (handleNode) {
        return {
            kind: `opening-handle`,
            id: handleNode.getAttribute(`data-fp-opening-handle`) as string
        };
    }
    const elementNode = target.closest(`[data-fp-element]`);
    if (elementNode) {
        return { kind: `element`, id: elementNode.getAttribute(`data-fp-element`) as string };
    }
    return { kind: `empty` };
};
