/** Photoshop-style temporary hand: while Space is held the stage pans with a
 *  left drag regardless of the active tool. Document-level listeners with the
 *  interactive-element guard + window-blur release (ImageEditor precedent —
 *  Space must keep activating focused buttons and fields). */

import { useEffect, useState, type RefObject } from "react";

const isInteractiveElement = (el: Element | null): boolean => {
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    if ([`button`, `input`, `select`, `textarea`, `a`].includes(tag)) return true;
    return el.getAttribute(`role`) === `button` || (el as HTMLElement).isContentEditable;
};

export const useSpacePan = (
    containerRef: RefObject<HTMLElement | null>,
    enabled: boolean
): boolean => {
    const [spaceHeld, setSpaceHeld] = useState(false);

    useEffect(() => {
        if (!enabled) return;
        const onDown = (e: KeyboardEvent) => {
            if (e.code !== `Space` && e.key !== ` `) return;
            if (isInteractiveElement(document.activeElement)) return;
            // Engage only when the editor owns the interaction (focus inside).
            if (!containerRef.current?.contains(document.activeElement)) return;
            e.preventDefault(); // pan, not page-scroll
            setSpaceHeld(true);
        };
        const onUp = (e: KeyboardEvent) => {
            if (e.code !== `Space` && e.key !== ` `) return;
            setSpaceHeld(false);
        };
        // Focus leaving the window mid-hold must drop the pan affordance.
        const onBlur = () => setSpaceHeld(false);
        document.addEventListener(`keydown`, onDown);
        document.addEventListener(`keyup`, onUp);
        window.addEventListener(`blur`, onBlur);
        return () => {
            document.removeEventListener(`keydown`, onDown);
            document.removeEventListener(`keyup`, onUp);
            window.removeEventListener(`blur`, onBlur);
            setSpaceHeld(false);
        };
    }, [enabled, containerRef]);

    return spaceHeld;
};
