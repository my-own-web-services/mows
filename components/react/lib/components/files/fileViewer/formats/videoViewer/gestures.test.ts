import { describe, expect, it } from "vitest";
import {
    GESTURE_BURST_RESET_MS,
    GESTURE_SEEK_STEP_SECONDS,
    GESTURE_SINGLE_TAP_DELAY_MS,
    initialGestureTrackerState,
    resolveGestureAction,
    resolveVerticalSwipe
} from "./gestures";

const tap = (
    timeStamp: number,
    offsetFraction: number,
    rtl = false
) => ({ timeStamp, offsetFraction, rtl });

describe(`resolveGestureAction`, () => {
    it(`classifies the first tap as a delayed single-tap toggle`, () => {
        const result = resolveGestureAction(initialGestureTrackerState, tap(1000, 0.1));
        expect(result.action).toEqual({ kind: `singleTap` });
        expect(result.state.lastTapAt).toBe(1000);
        expect(result.state.burst).toBeNull();
    });

    it(`completes a backward double-tap on the left third (LTR)`, () => {
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.2));
        const second = resolveGestureAction(first.state, tap(200, 0.15));
        expect(second.action).toEqual({
            kind: `seekTap`,
            side: `start`,
            deltaSeconds: -GESTURE_SEEK_STEP_SECONDS,
            totalSeconds: -GESTURE_SEEK_STEP_SECONDS
        });
        expect(second.state.burst).toEqual({ side: `start`, seconds: GESTURE_SEEK_STEP_SECONDS });
    });

    it(`completes a forward double-tap on the right third (LTR)`, () => {
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.9));
        // Strictly inside the window (the caller's toggle timer fires at
        // exactly the delay, so the boundary itself must expire it).
        const second = resolveGestureAction(first.state, tap(GESTURE_SINGLE_TAP_DELAY_MS - 1, 0.85));
        expect(second.action).toMatchObject({ kind: `seekTap`, side: `end`, deltaSeconds: 10 });
        expect(second.state.burst).toEqual({
            side: `end`,
            seconds: GESTURE_SEEK_STEP_SECONDS
        });
    });

    it(`consumes a middle-third double-tap without seeking`, () => {
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.5));
        const second = resolveGestureAction(first.state, tap(100, 0.5));
        expect(second.action).toBeNull();
        // No burst started — the next tap is a fresh single tap again.
        expect(second.state.burst).toBeNull();
    });

    it(`expires the double-tap window at exactly the delay boundary`, () => {
        // The component's toggle timer fires at exactly GESTURE_SINGLE_TAP_DELAY_MS;
        // a tap landing on that boundary must start a fresh sequence rather
        // than try to cancel an already-fired timer.
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.2));
        const second = resolveGestureAction(first.state, tap(GESTURE_SINGLE_TAP_DELAY_MS, 0.2));
        expect(second.action).toEqual({ kind: `singleTap` });
        expect(second.state.burst).toBeNull();
    });

    it(`accumulates consecutive double-taps 10 / 20 / 30 within the reset window`, () => {
        let state = initialGestureTrackerState;
        const fractions = [0.8];
        // First tap of the pair.
        const first = resolveGestureAction(state, tap(0, fractions[0]));
        state = first.state;
        // Second tap completes the double-tap (+10).
        const second = resolveGestureAction(state, tap(150, fractions[0]));
        expect(second.action).toMatchObject({ totalSeconds: 10 });
        state = second.state;
        // Third tap 300 ms later accumulates to +20.
        const third = resolveGestureAction(state, tap(450, fractions[0]));
        expect(third.action).toMatchObject({ deltaSeconds: 10, totalSeconds: 20 });
        state = third.state;
        // Fourth tap another 300 ms later reaches +30.
        const fourth = resolveGestureAction(state, tap(750, fractions[0]));
        expect(fourth.action).toMatchObject({ deltaSeconds: 10, totalSeconds: 30 });
        expect(fourth.state.burst).toEqual({ side: `end`, seconds: 30 });
    });

    it(`keeps accumulating when a continuation tap lands inside the single-tap window`, () => {
        // Triple-tap in rapid succession: the third tap arrives only 120 ms
        // after the second. It must NOT be re-paired as a new double-tap
        // (which would reset the total back to 10) — it accumulates instead.
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.9));
        const second = resolveGestureAction(first.state, tap(100, 0.9));
        const third = resolveGestureAction(second.state, tap(220, 0.9));
        expect(third.action).toMatchObject({ totalSeconds: 20 });
    });

    it(`expires the burst after the reset window and restarts with a single tap`, () => {
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.9));
        const second = resolveGestureAction(first.state, tap(150, 0.9));
        expect(second.state.burst).not.toBeNull();
        // Just past the reset window: no longer a burst continuation…
        const expired = resolveGestureAction(
            second.state,
            tap(150 + GESTURE_BURST_RESET_MS + 1, 0.9)
        );
        expect(expired.action).toEqual({ kind: `singleTap` });
        expect(expired.state.burst).toBeNull();
    });

    it(`flips direction into a fresh burst when the opposite edge is tapped`, () => {
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.9));
        const second = resolveGestureAction(first.state, tap(150, 0.9)); // +10 end
        const third = resolveGestureAction(second.state, tap(400, 0.1)); // start edge
        expect(third.action).toEqual({
            kind: `seekTap`,
            side: `start`,
            deltaSeconds: -GESTURE_SEEK_STEP_SECONDS,
            totalSeconds: -GESTURE_SEEK_STEP_SECONDS
        });
        expect(third.state.burst).toEqual({ side: `start`, seconds: GESTURE_SEEK_STEP_SECONDS });
    });

    it(`ignores a middle-third tap inside an active burst without resetting it`, () => {
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.9));
        const second = resolveGestureAction(first.state, tap(150, 0.9)); // burst +10
        const middle = resolveGestureAction(second.state, tap(500, 0.5));
        expect(middle.action).toBeNull();
        expect(middle.state.burst).toEqual({ side: `end`, seconds: 10 });
        // The burst survives and keeps accumulating afterwards.
        const again = resolveGestureAction(middle.state, tap(700, 0.85));
        expect(again.action).toMatchObject({ totalSeconds: 20 });
    });

    it(`mirrors sides under RTL so the physical right edge seeks backward`, () => {
        const first = resolveGestureAction(initialGestureTrackerState, tap(0, 0.9, true));
        const second = resolveGestureAction(first.state, tap(150, 0.9, true));
        // Physical right (fraction ≈ 0.9) IS the inline-start edge in RTL.
        expect(second.action).toMatchObject({
            side: `start`,
            deltaSeconds: -GESTURE_SEEK_STEP_SECONDS
        });
        const third = resolveGestureAction(second.state, tap(500, 0.1, true));
        expect(third.action).toMatchObject({
            side: `end`,
            deltaSeconds: GESTURE_SEEK_STEP_SECONDS,
            totalSeconds: GESTURE_SEEK_STEP_SECONDS
        });
    });
});

describe(`resolveVerticalSwipe`, () => {
    it(`recognises an upward swipe past the distance threshold`, () => {
        expect(resolveVerticalSwipe(100, 400, 105, 300)).toBe(`up`);
    });

    it(`recognises a downward swipe past the distance threshold`, () => {
        expect(resolveVerticalSwipe(100, 300, 95, 420)).toBe(`down`);
    });

    it(`ignores swipes shorter than the threshold`, () => {
        expect(resolveVerticalSwipe(100, 300, 100, 300 + 47)).toBeNull();
    });

    it(`ignores horizontal drags so scrubbing never toggles fullscreen`, () => {
        expect(resolveVerticalSwipe(100, 300, 300, 310)).toBeNull();
        // Predominantly horizontal even though dy crosses the threshold.
        expect(resolveVerticalSwipe(100, 300, 350, 380)).toBeNull();
    });
});
