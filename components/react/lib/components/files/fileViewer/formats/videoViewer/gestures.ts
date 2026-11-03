// Pure touch-gesture classification for the VideoViewer mobile layer
// (`gestures` / `swipeFullscreen` props). Receives raw tap/swipe geometry +
// timestamps and returns action descriptors; the component decides how to
// apply them and owns all timers. Splitting this out makes the accumulation
// math unit-testable without rendering React — same pattern as keyboard.ts.

/** Logical edge of the player surface. `start` follows writing direction:
 * in LTR it is the physical left third, in RTL the physical right third. */
export type SeekSide = `start` | `end`;

export type GestureAction =
    /** First tap of a sequence. The caller must delay executing the control
     * toggle by {@link GESTURE_SINGLE_TAP_DELAY_MS} so a second tap can still
     * upgrade the interaction into a double-tap seek. */
    | { kind: `singleTap` }
    /** Double-tap (or continuation tap) on one of the horizontal thirds.
     * `deltaSeconds` is what to commit NOW; `totalSeconds` is the signed
     * cumulative amount of the whole burst for the ephemeral indicator. */
    | {
          kind: `seekTap`;
          side: SeekSide;
          deltaSeconds: number;
          totalSeconds: number;
      };

export interface GestureTrackerState {
    /** Timestamp of the most recent classified tap, or null before any tap. */
    readonly lastTapAt: number | null;
    /** Active double-tap burst: side + accumulated seconds (unsigned). Null
     * while no burst is running. */
    readonly burst: { readonly side: SeekSide; readonly seconds: number } | null;
}

export const initialGestureTrackerState: GestureTrackerState = {
    lastTapAt: null,
    burst: null
};

/** A second tap arriving strictly within this window cancels the pending
 * single-tap action and completes a double-tap instead. The boundary itself
 * expires the window — consistent with the caller's timer firing at exactly
 * this delay. */
export const GESTURE_SINGLE_TAP_DELAY_MS = 250;
/** Consecutive double-taps accumulate (10/20/30…) as long as they land within
 * this window since the previous tap. After it expires the burst resets. */
export const GESTURE_BURST_RESET_MS = 800;
/** Seconds added per double-tap / burst continuation. */
export const GESTURE_SEEK_STEP_SECONDS = 10;
/** A tap counts as "edge" when it lands within the outer third of the
 * surface; the middle third is reserved (no seek). */
export const GESTURE_EDGE_FRACTION = 1 / 3;

/** Minimum vertical travel for a swipe to be recognised at all. */
export const SWIPE_MIN_DISTANCE_PX = 48;

export interface GestureTapInput {
    /** Monotonic timestamp of the tap (component passes Date.now()). */
    readonly timeStamp: number;
    /** Horizontal tap position as a fraction of the surface width, measured
     * from the PHYSICAL left edge (0 = left, 1 = right). */
    readonly offsetFraction: number;
    /** Whether the player surface renders right-to-left. Mirrors which
     * physical third maps to `start`/`end`. */
    readonly rtl: boolean;
}

/** Map a physical fraction to the logical side. Returns null for taps in the
 * middle third — those never seek. */
const sideForFraction = (fraction: number, rtl: boolean): SeekSide | null => {
    const clamped = Math.min(Math.max(fraction, 0), 1);
    // In RTL the inline-start edge sits on the physical RIGHT.
    const fromStart = rtl ? 1 - clamped : clamped;
    if (fromStart <= GESTURE_EDGE_FRACTION) return `start`;
    if (fromStart >= 1 - GESTURE_EDGE_FRACTION) return `end`;
    return null;
};

/**
 * Classify a tap against the tracker state and return the transition.
 *
 * Rules (in priority order):
 * 1. Burst continuation — a tap within {@link GESTURE_BURST_RESET_MS} of the
 *    previous tap while a burst is active accumulates another step on the
 *    same side. A tap on the OPPOSITE edge flips direction into a fresh
 *    burst; a middle-third tap is ignored but keeps the window alive.
 * 2. Second tap of a double-tap — arrives within
 *    {@link GESTURE_SINGLE_TAP_DELAY_MS} of the first tap and starts a new
 *    burst on the tapped side (middle third → consumed, no seek).
 * 3. Fresh single tap — everything else. The caller arms its delayed
 *    control-toggle timer.
 */
export const resolveGestureAction = (
    state: GestureTrackerState,
    input: GestureTapInput
): { state: GestureTrackerState; action: GestureAction | null } => {
    const deltaMs =
        state.lastTapAt === null ? Number.POSITIVE_INFINITY : input.timeStamp - state.lastTapAt;
    const now = input.timeStamp;

    if (state.burst && deltaMs < GESTURE_BURST_RESET_MS) {
        const side = sideForFraction(input.offsetFraction, input.rtl);
        if (side === null) {
            // Middle-third tap inside an active burst: neither accumulate nor
            // reset, but keep the burst window alive from this tap.
            return { state: { ...state, lastTapAt: now }, action: null };
        }
        const sign = side === `start` ? -1 : 1;
        if (side === state.burst.side) {
            const seconds = state.burst.seconds + GESTURE_SEEK_STEP_SECONDS;
            return {
                state: { lastTapAt: now, burst: { side, seconds } },
                action: {
                    kind: `seekTap`,
                    side,
                    deltaSeconds: sign * GESTURE_SEEK_STEP_SECONDS,
                    totalSeconds: sign * seconds
                }
            };
        }
        // Direction flip: start a fresh burst on the new side.
        return {
            state: { lastTapAt: now, burst: { side, seconds: GESTURE_SEEK_STEP_SECONDS } },
            action: {
                kind: `seekTap`,
                side,
                deltaSeconds: sign * GESTURE_SEEK_STEP_SECONDS,
                totalSeconds: sign * GESTURE_SEEK_STEP_SECONDS
            }
        };
    }

    if (state.lastTapAt !== null && deltaMs < GESTURE_SINGLE_TAP_DELAY_MS) {
        const side = sideForFraction(input.offsetFraction, input.rtl);
        if (side === null) {
            return { state: { lastTapAt: now, burst: null }, action: null };
        }
        const sign = side === `start` ? -1 : 1;
        return {
            state: {
                lastTapAt: now,
                burst: { side, seconds: GESTURE_SEEK_STEP_SECONDS }
            },
            action: {
                kind: `seekTap`,
                side,
                deltaSeconds: sign * GESTURE_SEEK_STEP_SECONDS,
                totalSeconds: sign * GESTURE_SEEK_STEP_SECONDS
            }
        };
    }

    return {
        state: { lastTapAt: now, burst: null },
        action: { kind: `singleTap` }
    };
};

/**
 * Classify a pointer drag between two points as a vertical swipe. Horizontal
 * drags and short movements return null so taps and scrubbing never trigger
 * fullscreen transitions.
 */
export const resolveVerticalSwipe = (
    startX: number,
    startY: number,
    endX: number,
    endY: number
): `up` | `down` | null => {
    const dx = endX - startX;
    const dy = endY - startY;
    if (Math.abs(dy) < SWIPE_MIN_DISTANCE_PX) return null;
    if (Math.abs(dx) >= Math.abs(dy)) return null;
    return dy < 0 ? `up` : `down`;
};

/**
 * Structural view of the Screen Orientation API. Declared locally instead of
 * relying on `ScreenOrientation.lock` in lib.dom — TypeScript's DOM lib only
 * grew those members recently and feature detection must work regardless.
 */
interface ScreenOrientationLock {
    readonly lock?: (orientation: string) => Promise<void>;
    readonly unlock?: () => void;
}

const orientationApi = (): ScreenOrientationLock | null => {
    if (typeof screen === `undefined`) return null;
    return (screen as { orientation?: ScreenOrientationLock }).orientation ?? null;
};

/**
 * Attempt a landscape orientation lock through the Screen Orientation API.
 * Silently does nothing where the API (or the specific lock) is unsupported —
 * fullscreen itself must not fail because orientation lock is unavailable.
 */
export const lockLandscapeIfSupported = (): void => {
    const orientation = orientationApi();
    if (!orientation || typeof orientation.lock !== `function`) return;
    try {
        void orientation.lock(`landscape`).catch(() => {
            // Rejected by the browser (unsupported in fullscreen-into-element,
            // user preference, iOS Safari…). Landscape stays best-effort.
        });
    } catch {
        // Some engines throw synchronously instead of rejecting.
    }
};

/** Release a previously-acquired landscape lock; best-effort like the lock. */
export const unlockOrientationIfSupported = (): void => {
    const orientation = orientationApi();
    if (!orientation || typeof orientation.unlock !== `function`) return;
    try {
        orientation.unlock();
    } catch {
        // No-op on engines that never granted a lock.
    }
};
