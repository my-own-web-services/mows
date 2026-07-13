/** Shared editor constants — sizes in metres unless suffixed otherwise. */

/** The drawable world. Navigation clamps against this, drawing does not. */
export const WORKSPACE = { minX: 0, minY: 0, maxX: 100, maxY: 100 } as const;

/** Default snap grid. */
export const GRID_DEFAULT = 0.25;

/** Wheel-zoom limits for the viewport width. */
export const ZOOM_MIN_SPAN = 0.5;
export const ZOOM_MAX_SPAN = 400;

/** Displayed width of an uncalibrated background image. */
export const DEFAULT_BACKGROUND_WIDTH_M = 12;

/** Pointer travel (px) before a press becomes a drag instead of a click. */
export const DRAG_THRESHOLD_PX = 3;

/** Screen-space interaction radii (converted to metres via pxPerMetre). */
export const VERTEX_HANDLE_RADIUS_PX = 5;
export const VERTEX_HIT_RADIUS_PX = 10;
export const WALL_SNAP_RADIUS_PX = 15;

/** Keyboard nudge distances. */
export const NUDGE_STEP_M = 0.25;
export const NUDGE_STEP_LARGE_M = 1;

/** Per-kind creation defaults (mirrors common construction dimensions). */
export const WALL_DEFAULTS = {
    thickness: 0.2,
    height: 2.7,
    baseHeight: 0
} as const;
export const DOOR_DEFAULTS = { width: 0.85, height: 2.1 } as const;
export const WINDOW_DEFAULTS = {
    width: 1.0,
    sillHeight: 0.9,
    height: 1.2
} as const;
export const FIXTURE_DEFAULTS = {
    size: [1, 0.6] as [number, number],
    height: 1,
    baseHeight: 0
} as const;

/** Undo payloads above this budget would be dropped by the ActionManager. */
export const UNDO_PAYLOAD_BYTE_BUDGET = 32768;

/** Fallback undo stack depth when no MowsProvider is present. */
export const FALLBACK_UNDO_DEPTH = 100;
