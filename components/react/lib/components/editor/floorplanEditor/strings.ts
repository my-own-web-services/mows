/** Translatable strings for {@link FloorplanEditor}. The shape is owned by the
 *  core `Translation` interface (`lib/lib/languages.ts`); we derive the type
 *  from there so the component and the translations can never drift, and ship
 *  an English fallback for rendering outside a `MowsProvider` (tests). */

import type { Translation } from "@/lib/languages";

export type FloorplanEditorStrings = Translation[`floorplanEditor`];

/** English fallback used when the component renders without a provider. */
export const DEFAULT_FLOORPLAN_EDITOR_STRINGS: FloorplanEditorStrings = {
    ariaLabel: `Floor plan editor`,
    tools: {
        select: `Select`,
        pan: `Pan`,
        wall: `Wall`,
        zone: `Zone`,
        stairs: `Stairs`,
        door: `Door`,
        window: `Window`,
        fixture: `Fixture`,
        calibrate: `Calibrate scale`
    },
    kinds: {
        wall: `Wall`,
        door: `Door`,
        window: `Window`,
        zone: `Zone`,
        stairs: `Stairs`,
        fixture: `Fixture`,
        custom: `Element`
    },
    elementsPanel: {
        heading: `Elements`,
        empty: `No elements on this level yet.`,
        deleteElement: `Delete {label}`,
        background: `Background image`
    },
    inspector: {
        empty: `Select an element to edit it.`,
        multiple: `{count} elements selected`,
        label: `Label`,
        thickness: `Thickness (m)`,
        height: `Height (m)`,
        baseHeight: `Base height (m)`,
        width: `Width (m)`,
        sillHeight: `Sill height (m)`,
        hinge: `Hinge`,
        hingeStart: `Start`,
        hingeEnd: `End`,
        swingSide: `Opens to`,
        swingLeft: `Left`,
        swingRight: `Right`,
        directionDeg: `Direction (°)`,
        steps: `Steps`,
        targetLevel: `Leads to level`,
        none: `none`,
        opacity: `Opacity`,
        deleteSelection: `Delete selection`
    },
    levels: {
        heading: `Level`,
        add: `Add level`,
        remove: `Delete level`,
        defaultName: `Level {n}`
    },
    topBar: {
        zoomIn: `Zoom in`,
        zoomOut: `Zoom out`,
        fit: `Fit to content`,
        undo: `Undo`,
        redo: `Redo`,
        togglePanel: `Toggle side panel`
    },
    calibration: {
        hint: `Click two points with a known distance (Esc cancels).`,
        title: `Set scale`,
        body: `How far apart are the two marked points in reality?`,
        distance: `Distance (m)`,
        apply: `Apply`,
        tooClose: `The two points are too close together.`
    },
    background: {
        calibrate: `Calibrate scale`,
        remove: `Remove background`
    },
    draft: {
        finish: `Finish`,
        cancel: `Cancel`
    },
    invalidOpening: `This opening does not fit its wall segment.`,
    undoTargetMissing: `The document changed — this undo step no longer applies.`
};
