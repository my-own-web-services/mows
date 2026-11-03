import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Button } from "../../../../ui/button";

// jsdom doesn't implement HTMLMediaElement.play/pause/load; stub them so the
// component's `videoEl.play()` / `videoEl.load()` calls don't throw.
beforeAll(() => {
    Object.defineProperty(HTMLMediaElement.prototype, `play`, {
        configurable: true,
        value: vi.fn(async function play(this: HTMLMediaElement) {
            this.dispatchEvent(new Event(`play`));
        })
    });
    Object.defineProperty(HTMLMediaElement.prototype, `pause`, {
        configurable: true,
        value: vi.fn(function pause(this: HTMLMediaElement) {
            this.dispatchEvent(new Event(`pause`));
        })
    });
    Object.defineProperty(HTMLMediaElement.prototype, `load`, {
        configurable: true,
        value: vi.fn()
    });
});

interface MockPlayer {
    attach: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
    getVariantTracks: ReturnType<typeof vi.fn>;
    getTextTracks: ReturnType<typeof vi.fn>;
    getConfiguration: ReturnType<typeof vi.fn>;
    configure: ReturnType<typeof vi.fn>;
    selectVariantTrack: ReturnType<typeof vi.fn>;
    selectTextTrack: ReturnType<typeof vi.fn>;
}

// Tests claim the latest constructed player here. Sharing module-level state
// like this is what lets the per-test `vi.mock` factory return a fresh
// player and lets the test reach in to inspect it.
const playerInstances: MockPlayer[] = [];
const isShakaSupported = vi.fn(() => true);
const ensurePolyfills = vi.fn();
const PlayerCtor = vi.fn(() => {
    const player: MockPlayer = {
        attach: vi.fn(async () => undefined),
        load: vi.fn(async () => undefined),
        destroy: vi.fn(async () => undefined),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        getVariantTracks: vi.fn(() => []),
        getTextTracks: vi.fn(() => []),
        getConfiguration: vi.fn(() => ({ abr: { enabled: true } })),
        configure: vi.fn(),
        selectVariantTrack: vi.fn(),
        selectTextTrack: vi.fn()
    };
    playerInstances.push(player);
    return player;
});

vi.mock(`./shakaModule`, () => ({
    ensurePolyfills,
    isShakaSupported,
    shaka: {
        Player: PlayerCtor,
        util: { Error: class ShakaError extends Error {} }
    }
}));

// Import lazily so the mock above is established first.
const importVideoViewer = async () => (await import(`./VideoViewer`)).default;

beforeEach(() => {
    playerInstances.length = 0;
    isShakaSupported.mockReturnValue(true);
    PlayerCtor.mockClear();
    ensurePolyfills.mockClear();
});

afterEach(() => {
    vi.clearAllMocks();
});

describe(`VideoViewer`, () => {
    it(`installs Shaka polyfills and constructs one Player per mount`, async () => {
        const VideoViewer = await importVideoViewer();
        render(<VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />);
        await waitFor(() => {
            expect(ensurePolyfills).toHaveBeenCalledTimes(1);
            expect(PlayerCtor).toHaveBeenCalledTimes(1);
            expect(playerInstances[0].attach).toHaveBeenCalled();
            expect(playerInstances[0].load).toHaveBeenCalledWith(
                `https://example.test/clip.mp4`
            );
        });
    });

    it(`uses native <video controls> when Shaka is not supported`, async () => {
        isShakaSupported.mockReturnValue(false);
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
        );
        expect(PlayerCtor).not.toHaveBeenCalled();
        const video = container.querySelector(`video`)!;
        expect(video).toBeInTheDocument();
        expect(video).toHaveAttribute(`controls`);
        // No custom control bar should render in native fallback mode.
        expect(screen.queryByRole(`toolbar`)).not.toBeInTheDocument();
    });

    it(`re-uses the same Player when src changes and calls load() again`, async () => {
        const VideoViewer = await importVideoViewer();
        const { rerender } = render(
            <VideoViewer src={`https://example.test/a.mp4`} mimeType={`video/mp4`} />
        );
        await waitFor(() => expect(playerInstances).toHaveLength(1));
        const player = playerInstances[0];
        await waitFor(() =>
            expect(player.load).toHaveBeenCalledWith(`https://example.test/a.mp4`)
        );

        rerender(<VideoViewer src={`https://example.test/b.mp4`} mimeType={`video/mp4`} />);
        await waitFor(() => {
            expect(player.load).toHaveBeenCalledWith(`https://example.test/b.mp4`);
            // No additional player constructed on src change.
            expect(playerInstances).toHaveLength(1);
            expect(PlayerCtor).toHaveBeenCalledTimes(1);
        });
    });

    it(`destroys the Player on unmount`, async () => {
        const VideoViewer = await importVideoViewer();
        const { unmount } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
        );
        await waitFor(() => expect(playerInstances).toHaveLength(1));
        const player = playerInstances[0];
        unmount();
        expect(player.destroy).toHaveBeenCalled();
    });

    it(`renders the custom control bar when Shaka is supported`, async () => {
        const VideoViewer = await importVideoViewer();
        render(<VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />);
        await waitFor(() => {
            // The ControlBar uses role="toolbar"
            expect(screen.getByRole(`toolbar`)).toBeInTheDocument();
        });
    });

    it(`Play/Pause control toggles HTMLMediaElement state`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
        );
        const video = container.querySelector(`video`)!;
        const playBtn = await screen.findByRole(`button`, { name: /^Play$/i });
        await act(async () => {
            fireEvent.click(playBtn);
        });
        expect(video.play).toHaveBeenCalled();
        // After the synthetic `play` event fires from our stub, the button
        // re-labels to "Pause".
        await screen.findByRole(`button`, { name: /^Pause$/i });
    });

    it(`Mute button toggles the underlying video.muted property`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
        );
        const video = container.querySelector(`video`)!;
        expect(video.muted).toBe(false);
        const muteBtn = await screen.findByRole(`button`, { name: /^Mute$/i });
        await act(async () => {
            fireEvent.click(muteBtn);
        });
        expect(video.muted).toBe(true);
        await screen.findByRole(`button`, { name: /^Unmute$/i });
    });

    it(`Spacebar keypress on the wrapper toggles play/pause`, async () => {
        // QA-19: the previous version only asserted that Space → play. We
        // need the second half — Space → pause — so a regression where the
        // handler always calls play() doesn't slip past.
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        const video = container.querySelector(`video`)!;

        await act(async () => {
            fireEvent.keyDown(wrapper, { key: ` `, code: `Space` });
        });
        expect(video.play).toHaveBeenCalled();

        // Force the element into the playing state so the toggle resolves
        // to "pause" instead of being a second `play()` call.
        Object.defineProperty(video, `paused`, { configurable: true, value: false });
        await act(async () => {
            fireEvent.keyDown(wrapper, { key: ` `, code: `Space` });
        });
        expect(video.pause).toHaveBeenCalled();
    });

    it(`does not hijack keydowns bubbling from focused control-bar widgets`, async () => {
        // Finding 262: a keydown that originates on a control-bar button (its
        // e.target) must reach the button's native handler untouched. The
        // wrapper handler only owns keys targeting the wrapper or the video
        // surface, so Space on the Play button must NOT fire togglePlay a
        // second time via the wrapper.
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
        );
        const video = container.querySelector(`video`)!;
        const playBtn = await screen.findByRole(`button`, { name: /^Play$/i });
        await act(async () => {
            fireEvent.keyDown(playBtn, { key: ` `, code: `Space` });
        });
        // The wrapper's handler bailed on the target guard: no play() call.
        expect(video.play).not.toHaveBeenCalled();
    });

    it(`closes the boosted-volume AudioContext on unmount`, async () => {
        // Finding 260: boosting volume above 1.0 lazily builds a Web Audio
        // graph owned by the instance. Unmount must close its AudioContext,
        // or browsers (which cap concurrent contexts per tab) eventually
        // refuse to create new ones and the audio hardware stays held.
        const close = vi.fn(async () => undefined);
        class MockAudioContext {
            state = `running`;
            destination = {};
            close = close;
            resume = vi.fn(async () => undefined);
            createMediaElementSource = vi.fn(() => ({ connect: vi.fn() }));
            createDynamicsCompressor = vi.fn(() => ({ connect: vi.fn() }));
            createGain = vi.fn(() => ({ connect: vi.fn(), gain: { value: 1 } }));
        }
        const win = window as Window & { AudioContext?: unknown };
        const original = win.AudioContext;
        win.AudioContext = MockAudioContext as unknown as typeof AudioContext;
        try {
            const VideoViewer = await importVideoViewer();
            const { container, unmount } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            // ArrowUp pushes volume from 1.0 to 1.1, crossing into GainNode
            // territory and constructing the AudioContext.
            await act(async () => {
                fireEvent.keyDown(wrapper, { key: `ArrowUp`, code: `ArrowUp` });
            });
            unmount();
            expect(close).toHaveBeenCalled();
        } finally {
            win.AudioContext = original;
        }
    });

    it(`re-reveals the auto-hidden control bar on keyboard interaction`, async () => {
        // Finding 263: while playing, the control bar auto-hides after 2.5s.
        // A keyboard-only user must be able to bring it back — otherwise the
        // controls are permanently lost and the hidden toolbar keeps stealing
        // focus. When hidden the toolbar is `inert` (out of the tab order);
        // any handled key reveals it again.
        const VideoViewer = await importVideoViewer();
        vi.useFakeTimers();
        try {
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            // Paused → controls are always shown, not inert.
            expect(toolbar).not.toHaveAttribute(`inert`);

            // Start playback so the auto-hide path becomes active.
            act(() => {
                fireEvent.keyDown(wrapper, { key: ` `, code: `Space` });
            });
            Object.defineProperty(video, `paused`, { configurable: true, value: false });
            // Pointer movement (re-)arms the hide timer now that we're playing.
            act(() => {
                fireEvent.pointerMove(wrapper);
            });
            // Advance past the 2.5s auto-hide window.
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            expect(toolbar).toHaveAttribute(`inert`);

            // A keyboard shortcut brings the controls back into view + tab order.
            act(() => {
                fireEvent.keyDown(wrapper, { key: `ArrowRight`, code: `ArrowRight` });
            });
            expect(toolbar).not.toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`renders playback errors through the translation strings (no hardcoded English)`, async () => {
        // Finding 265: the error overlay must format a structured error via the
        // merged VideoViewerStrings, not a hardcoded English literal. A Shaka
        // error carries a {code}/{category} placeholder template.
        const VideoViewer = await importVideoViewer();
        const shakaModule = await import(`./shakaModule`);
        const { rerender } = render(
            <VideoViewer src={`https://example.test/a.mp4`} mimeType={`video/mp4`} />
        );
        await waitFor(() => expect(playerInstances).toHaveLength(1));
        const player = playerInstances[0];

        // Build a value that satisfies `instanceof shaka.util.Error` (same
        // mocked class the component sees) without invoking the real
        // multi-arg constructor.
        const err = Object.assign(
            Object.create(shakaModule.shaka.util.Error.prototype),
            { code: 3016, category: 1, message: `` }
        );
        player.load.mockRejectedValueOnce(err);
        rerender(<VideoViewer src={`https://example.test/b.mp4`} mimeType={`video/mp4`} />);

        await screen.findByText(`Shaka error (code 3016, category 1)`);
        // A caller-supplied `strings` override wins over the built-in English.
        rerender(
            <VideoViewer
                src={`https://example.test/b.mp4`}
                mimeType={`video/mp4`}
                strings={{ errorShaka: `Fehler {code}/{category}` }}
            />
        );
        await screen.findByText(`Fehler 3016/1`);
    });
});

// ---------------------------------------------------------------------------
// Touch gesture layer (`gestures` prop)
// ---------------------------------------------------------------------------

/** Pin the wrapper's box so tap fractions are deterministic in jsdom. */
const stubWrapperRect = (el: Element, width: number): void => {
    el.getBoundingClientRect = () =>
        ({
            x: 0,
            y: 0,
            top: 0,
            left: 0,
            bottom: 100,
            right: width,
            width,
            height: 100,
            toJSON: () => ({})
        }) as DOMRect;
};

const touchTapAt = (el: Element, clientX: number, clientY = 50): void => {
    fireEvent.pointerDown(el, { pointerType: `touch`, pointerId: 1, clientX, clientY });
    fireEvent.pointerUp(el, { pointerType: `touch`, pointerId: 1, clientX, clientY });
};

/** Puts the player into the "playing" state so control visibility is driven
 * solely by `controlsVisible` (while paused the bar is always shown). */
const startPlayback = async (video: HTMLVideoElement): Promise<void> => {
    Object.defineProperty(video, `paused`, { configurable: true, value: false });
    await act(async () => {
        video.dispatchEvent(new Event(`play`));
    });
};

describe(`VideoViewer touch gestures`, () => {
    it(`toggles control visibility after the disambiguation delay on single tap`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            stubWrapperRect(wrapper, 300);
            await startPlayback(video);
            act(() => {
                fireEvent.pointerMove(wrapper);
            });
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            expect(toolbar).toHaveAttribute(`inert`);

            // Single tap — the toggle must wait for the double-tap window.
            act(() => {
                touchTapAt(wrapper, 150);
            });
            act(() => {
                vi.advanceTimersByTime(249);
            });
            expect(toolbar).toHaveAttribute(`inert`);
            act(() => {
                vi.advanceTimersByTime(1);
            });
            expect(toolbar).not.toHaveAttribute(`inert`);

            // A second deliberate tap hides them again.
            act(() => {
                touchTapAt(wrapper, 150);
            });
            act(() => {
                vi.advanceTimersByTime(250);
            });
            expect(toolbar).toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`double-tapping cancels the pending single-tap toggle and seeks −10 s`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            stubWrapperRect(wrapper, 300);
            await startPlayback(video);
            Object.defineProperty(video, `currentTime`, {
                configurable: true,
                value: 30,
                writable: true
            });
            act(() => {
                fireEvent.pointerMove(wrapper);
            });
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            expect(toolbar).toHaveAttribute(`inert`);

            // Two quick taps on the physical left third.
            act(() => {
                touchTapAt(wrapper, 20);
                touchTapAt(wrapper, 25);
            });
            expect(video.currentTime).toBe(20);
            // The pending control toggle was cancelled by the second tap:
            // well past the delay the controls are still hidden (jellyfin-
            // parity B6: a seek must not surface the controls).
            act(() => {
                vi.advanceTimersByTime(400);
            });
            expect(toolbar).toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`accumulates consecutive double taps +10/+20/+30 with an ephemeral indicator`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            stubWrapperRect(wrapper, 300);
            Object.defineProperty(video, `currentTime`, {
                configurable: true,
                value: 5,
                writable: true
            });

            // Double-tap on the right third → +10.
            act(() => {
                touchTapAt(wrapper, 280);
                touchTapAt(wrapper, 280);
            });
            expect(video.currentTime).toBe(15);
            expect(screen.getByText(`+10 s`)).toBeInTheDocument();

            // Continuation taps inside the reset window stack up.
            act(() => {
                vi.advanceTimersByTime(300);
                touchTapAt(wrapper, 280);
            });
            expect(video.currentTime).toBe(25);
            expect(screen.getByText(`+20 s`)).toBeInTheDocument();

            act(() => {
                vi.advanceTimersByTime(300);
                touchTapAt(wrapper, 280);
            });
            expect(video.currentTime).toBe(35);
            expect(screen.getByText(`+30 s`)).toBeInTheDocument();

            // After the reset window since the last tap the indicator fades.
            act(() => {
                vi.advanceTimersByTime(800);
            });
            expect(screen.queryByText(`+30 s`)).not.toBeInTheDocument();

            // And a fresh double-tap starts from the committed position again.
            act(() => {
                touchTapAt(wrapper, 280);
                touchTapAt(wrapper, 280);
            });
            expect(video.currentTime).toBe(45);
            expect(screen.getByText(`+10 s`)).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it(`gesture seeks do not re-arm or reset the control auto-hide timer`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            stubWrapperRect(wrapper, 300);
            Object.defineProperty(video, `currentTime`, {
                configurable: true,
                value: 40,
                writable: true
            });
            await startPlayback(video);
            act(() => {
                fireEvent.pointerMove(wrapper);
            });
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            expect(toolbar).toHaveAttribute(`inert`);

            // Seeking via double-tap must leave the auto-hide state alone.
            act(() => {
                touchTapAt(wrapper, 280);
                touchTapAt(wrapper, 280);
            });
            expect(video.currentTime).toBe(50);
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            expect(toolbar).toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`keeps desktop mouse behaviour while the gesture layer is enabled`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
        );
        const video = container.querySelector(`video`)!;
        // A plain mouse click still toggles play (the gesture layer is
        // touch-only and must not change pointer/mouse behaviour).
        await act(async () => {
            fireEvent.click(container.querySelector(`.VideoViewer`)!);
        });
        expect(video.play).toHaveBeenCalled();
        // Mouse pointer events never classify as taps/swipes.
        fireEvent.pointerDown(container.querySelector(`.VideoViewer`)!, {
            pointerType: `mouse`,
            pointerId: 1,
            clientX: 10,
            clientY: 10
        });
        fireEvent.pointerUp(container.querySelector(`.VideoViewer`)!, {
            pointerType: `mouse`,
            pointerId: 1,
            clientX: 200,
            clientY: 90
        });
        // No crash, no fullscreen request, no seek side effects asserted elsewhere.
    });
});

describe(`VideoViewer swipe fullscreen`, () => {
    // vitest's jsdom environment exposes TWO different Screen objects: the
    // `screen` global bound into the test file and `window.screen`, which is
    // what lib modules resolve at runtime. Stub both so the Screen
    // Orientation API feature-detection inside the component sees the spies.
    const stubFullscreenApis = (
        wrapper: Element
    ): { lock: ReturnType<typeof vi.fn>; unlock: ReturnType<typeof vi.fn> } => {
        const element = wrapper as HTMLElement;
        element.requestFullscreen = vi.fn(() => Promise.resolve());
        document.exitFullscreen = vi.fn(() => Promise.resolve());
        const lock = vi.fn(() => Promise.resolve());
        const unlock = vi.fn();
        const orientation = { lock, unlock };
        for (const candidate of [
            screen as unknown,
            (window as unknown as { screen?: unknown }).screen
        ]) {
            if (candidate && typeof candidate === `object`) {
                Object.defineProperty(candidate, `orientation`, {
                    configurable: true,
                    value: orientation
                });
            }
        }
        return { lock, unlock };
    };

    const setFullscreenElement = (value: Element | null): void => {
        Object.defineProperty(document, `fullscreenElement`, {
            configurable: true,
            value
        });
    };

    afterEach(() => {
        setFullscreenElement(null);
    });

    it(`swipe up enters fullscreen and attempts a landscape lock`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                swipeFullscreen
            />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        const { lock } = stubFullscreenApis(wrapper);
        await act(async () => {
            fireEvent.pointerDown(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 400
            });
            fireEvent.pointerUp(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 155,
                clientY: 290
            });
        });
        expect(wrapper.requestFullscreen).toHaveBeenCalledTimes(1);
        expect(lock).toHaveBeenCalledWith(`landscape`);
    });

    it(`swipe down exits OUR fullscreen but not another element's`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                swipeFullscreen
            />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        const { unlock } = stubFullscreenApis(wrapper);

        // Another element owns fullscreen → a swipe down must do nothing.
        setFullscreenElement(document.body);
        await act(async () => {
            fireEvent.pointerDown(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 200
            });
            fireEvent.pointerUp(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 340
            });
        });
        expect(document.exitFullscreen).not.toHaveBeenCalled();

        // Our own wrapper owns fullscreen → exits and releases the lock.
        setFullscreenElement(wrapper);
        await act(async () => {
            fireEvent.pointerDown(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 200
            });
            fireEvent.pointerUp(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 148,
                clientY: 330
            });
        });
        expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
        expect(unlock).toHaveBeenCalled();
    });

    it(`ignores short or horizontal drags and mouse pointers`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                swipeFullscreen
            />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        stubFullscreenApis(wrapper);

        // Too short to be a swipe.
        await act(async () => {
            fireEvent.pointerDown(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 300
            });
            fireEvent.pointerUp(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 260
            });
        });
        // Horizontal scrub-like drag.
        await act(async () => {
            fireEvent.pointerDown(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 100,
                clientY: 300
            });
            fireEvent.pointerUp(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 320,
                clientY: 330
            });
        });
        // Mouse pointer, large vertical travel.
        await act(async () => {
            fireEvent.pointerDown(wrapper, {
                pointerType: `mouse`,
                pointerId: 1,
                clientX: 150,
                clientY: 400
            });
            fireEvent.pointerUp(wrapper, {
                pointerType: `mouse`,
                pointerId: 1,
                clientX: 150,
                clientY: 200
            });
        });
        expect(wrapper.requestFullscreen).not.toHaveBeenCalled();
        expect(document.exitFullscreen).not.toHaveBeenCalled();
    });

    it(`swallows unsupported orientation locks without failing the fullscreen entry`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                swipeFullscreen
            />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        wrapper.requestFullscreen = vi.fn(() => Promise.resolve());
        document.exitFullscreen = vi.fn(() => Promise.resolve());
        // Screen Orientation API entirely absent (old iOS Safari).
        for (const candidate of [
            screen as unknown,
            (window as unknown as { screen?: unknown }).screen
        ]) {
            if (candidate && typeof candidate === `object`) {
                Object.defineProperty(candidate, `orientation`, {
                    configurable: true,
                    value: undefined
                });
            }
        }
        await act(async () => {
            fireEvent.pointerDown(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 400
            });
            fireEvent.pointerUp(wrapper, {
                pointerType: `touch`,
                pointerId: 1,
                clientX: 150,
                clientY: 290
            });
        });
        expect(wrapper.requestFullscreen).toHaveBeenCalledTimes(1);
    });
});

describe(`VideoViewer persistent progress bar`, () => {
    it(`renders no persistent progress bar by default`, async () => {
        const VideoViewer = await importVideoViewer();
        render(<VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />);
        await waitFor(() => expect(screen.getByRole(`toolbar`)).toBeInTheDocument());
        expect(screen.queryByRole(`button`, { name: `Show controls` })).not.toBeInTheDocument();
    });

    it(`shows the collapsed bar only while playing with controls hidden`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer
                    src={`https://example.test/clip.mp4`}
                    mimeType={`video/mp4`}
                    persistentProgress
                />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const shell = container.querySelector(`.VideoViewerPersistentProgress`)!;
            await startPlayback(video);

            // Controls visible → the full seek row owns the bottom edge; the
            // slim bar is faded out and inert.
            expect(shell.className).toContain(`opacity-0`);

            act(() => {
                fireEvent.pointerMove(wrapper);
            });
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            // Controls hidden during playback → the slim floating bar shows.
            expect(shell.className).toContain(`opacity-100`);
            expect(shell.className).not.toContain(`pointer-events-none`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`reveals the controls when the collapsed bar is tapped`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer
                    src={`https://example.test/clip.mp4`}
                    mimeType={`video/mp4`}
                    persistentProgress
                />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            await startPlayback(video);
            act(() => {
                fireEvent.pointerMove(wrapper);
            });
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            expect(toolbar).toHaveAttribute(`inert`);
            await act(async () => {
                fireEvent.click(screen.getByRole(`button`, { name: `Show controls` }));
            });
            expect(toolbar).not.toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`syncs position and buffered extent from timeupdate / progress events`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                persistentProgress
            />
        );
        const video = container.querySelector(`video`)!;
        Object.defineProperty(video, `duration`, { configurable: true, value: 200 });
        Object.defineProperty(video, `buffered`, {
            configurable: true,
            value: { length: 1, end: () => 50 }
        });
        Object.defineProperty(video, `currentTime`, {
            configurable: true,
            value: 50,
            writable: true
        });
        await act(async () => {
            // loadedmetadata publishes status.duration; progress + timeupdate
            // then drive the played/buffered fills.
            video.dispatchEvent(new Event(`loadedmetadata`));
            video.dispatchEvent(new Event(`progress`));
            video.dispatchEvent(new Event(`timeupdate`));
        });
        const played = container.querySelector(`[data-testid="persistent-progress-played"]`)!;
        const buffered = container.querySelector(
            `[data-testid="persistent-progress-buffered"]`
        )!;
        // 50 / 200 = 25 % for both fills at this instant.
        expect(played).toHaveStyle({ width: `25%` });
        expect(buffered).toHaveStyle({ width: `25%` });
    });
});

describe(`VideoViewer autoplay next`, () => {
    it(`renders no autoplay switch when onAutoplayNextChange is missing`, async () => {
        const VideoViewer = await importVideoViewer();
        render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                autoplayNext
            />
        );
        await waitFor(() => expect(screen.getByRole(`toolbar`)).toBeInTheDocument());
        expect(screen.queryByRole(`switch`)).not.toBeInTheDocument();
    });

    it(`round-trips the controlled switch through onAutoplayNextChange`, async () => {
        const VideoViewer = await importVideoViewer();
        const handleAutoplayNextChange = vi.fn();
        const { rerender } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                autoplayNext={true}
                onAutoplayNextChange={handleAutoplayNextChange}
            />
        );
        const toolbar = await screen.findByRole(`toolbar`);
        const switchEl = within(toolbar).getByRole(`switch`, { name: `Autoplay next` });
        expect(switchEl).toHaveAttribute(`aria-checked`, `true`);
        await act(async () => {
            fireEvent.click(switchEl);
        });
        // Controlled component: the parent decides — the callback reports the
        // requested next state instead of mutating internal state.
        expect(handleAutoplayNextChange).toHaveBeenCalledWith(false);
        expect(switchEl).toHaveAttribute(`aria-checked`, `true`);
        // Parent persists + feeds the new state back through props.
        rerender(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                autoplayNext={false}
                onAutoplayNextChange={handleAutoplayNextChange}
            />
        );
        expect(within(toolbar).getByRole(`switch`, { name: `Autoplay next` })).toHaveAttribute(
            `aria-checked`,
            `false`
        );
    });
});

describe(`VideoViewer actions slot and ended callback`, () => {
    it(`fires onEnded when the underlying video ends`, async () => {
        const VideoViewer = await importVideoViewer();
        const handleEnded = vi.fn();
        const { container } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                onEnded={handleEnded}
            />
        );
        const video = container.querySelector(`video`)!;
        await act(async () => {
            video.dispatchEvent(new Event(`ended`));
        });
        expect(handleEnded).toHaveBeenCalledTimes(1);
    });

    it(`renders injected action buttons inside the control cluster`, async () => {
        const VideoViewer = await importVideoViewer();
        render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                actions={
                    <Button size={`icon-sm`} aria-label={`Episode info`}>
                        i
                    </Button>
                }
            />
        );
        const toolbar = await screen.findByRole(`toolbar`);
        expect(within(toolbar).getByRole(`button`, { name: `Episode info` })).toBeInTheDocument();
    });
});

describe(`VideoViewer touch-layer pointer discipline`, () => {
    const stubFullscreenApis = (
        wrapper: Element
    ): { requestFullscreen: ReturnType<typeof vi.fn>; exitFullscreen: ReturnType<typeof vi.fn> } => {
        const element = wrapper as HTMLElement;
        const requestFullscreen = vi.fn(() => Promise.resolve());
        const exitFullscreen = vi.fn(() => Promise.resolve());
        element.requestFullscreen = requestFullscreen;
        document.exitFullscreen = exitFullscreen;
        return { requestFullscreen, exitFullscreen };
    };

    const setFullscreenElement = (value: Element | null): void => {
        Object.defineProperty(document, `fullscreenElement`, {
            configurable: true,
            value
        });
    };

    afterEach(() => {
        setFullscreenElement(null);
    });

    it(`ignores touch pointermove so the tap layer solely drives visibility`, async () => {
        // A real touch tap emits pointermove events before pointerup; if the
        // hover-reveal reacted to them, a single tap could never HIDE the
        // controls deterministically and a double-tap seek would re-arm the
        // auto-hide timer (violating B6).
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            await startPlayback(video);
            act(() => {
                touchTapAt(wrapper, 150);
            });
            act(() => {
                vi.advanceTimersByTime(260);
            });
            expect(toolbar).toHaveAttribute(`inert`);

            act(() => {
                fireEvent.pointerMove(wrapper, { pointerType: `touch` });
            });
            expect(toolbar).toHaveAttribute(`inert`);
            act(() => {
                vi.advanceTimersByTime(2500);
            });
            expect(toolbar).toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`ignores the implicit touch pointerleave after a revealing tap`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            await startPlayback(video);
            act(() => {
                touchTapAt(wrapper, 150);
            });
            act(() => {
                vi.advanceTimersByTime(260);
            });
            act(() => {
                touchTapAt(wrapper, 150);
            });
            act(() => {
                vi.advanceTimersByTime(260);
            });
            expect(toolbar).not.toHaveAttribute(`inert`);

            // Touch pointers emit an implicit leave right after pointerup —
            // it must not undo the tap decision.
            act(() => {
                fireEvent.pointerLeave(wrapper, { pointerType: `touch` });
            });
            expect(toolbar).not.toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`keeps revealing the controls on mouse pointermove while gestures run`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            await startPlayback(video);
            act(() => {
                touchTapAt(wrapper, 150);
            });
            act(() => {
                vi.advanceTimersByTime(260);
            });
            expect(toolbar).toHaveAttribute(`inert`);

            act(() => {
                fireEvent.pointerMove(wrapper, { pointerType: `mouse` });
            });
            expect(toolbar).not.toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`does not toggle fullscreen via the synthetic dblclick after a double-tap seek`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        const video = container.querySelector(`video`)!;
        const { requestFullscreen, exitFullscreen } = stubFullscreenApis(wrapper);
        Object.defineProperty(video, `currentTime`, {
            configurable: true,
            value: 30,
            writable: true
        });
        stubWrapperRect(wrapper, 300);
        act(() => {
            touchTapAt(wrapper, 20);
            touchTapAt(wrapper, 25);
        });
        expect(video.currentTime).toBe(20);
        act(() => {
            fireEvent.doubleClick(wrapper);
        });
        expect(requestFullscreen).not.toHaveBeenCalled();
        expect(exitFullscreen).not.toHaveBeenCalled();
    });

    it(`keeps desktop double-click-to-fullscreen while the gesture layer is enabled`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        const { requestFullscreen } = stubFullscreenApis(wrapper);
        act(() => {
            fireEvent.doubleClick(wrapper);
        });
        expect(requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it(`lets the first touched pointer own the gesture session (multi-touch safety)`, async () => {
        const VideoViewer = await importVideoViewer();
        const { container } = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                swipeFullscreen
            />
        );
        const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
        const { requestFullscreen, exitFullscreen } = stubFullscreenApis(wrapper);
        setFullscreenElement(wrapper);

        // Finger 2 joins mid-gesture. Its release carries large vertical
        // travel but must NOT be classified — only the owning pointer's
        // session may produce an action, or a pinch would tear down our
        // fullscreen (or trigger random seeks).
        await act(async () => {
            fireEvent.pointerDown(wrapper, { pointerType: `touch`, pointerId: 1, clientX: 150, clientY: 400 });
            fireEvent.pointerDown(wrapper, { pointerType: `touch`, pointerId: 2, clientX: 150, clientY: 100 });
            fireEvent.pointerUp(wrapper, { pointerType: `touch`, pointerId: 2, clientX: 150, clientY: 340 });
        });
        expect(exitFullscreen).not.toHaveBeenCalled();
        expect(requestFullscreen).not.toHaveBeenCalled();

        // The owning finger still classifies from ITS OWN start point: the
        // upward travel enters fullscreen only when nobody owns it yet —
        // here the wrapper is already fullscreen, so nothing is requested.
        await act(async () => {
            fireEvent.pointerUp(wrapper, { pointerType: `touch`, pointerId: 1, clientX: 155, clientY: 280 });
        });
        expect(requestFullscreen).not.toHaveBeenCalled();
    });

    it(`cancels the pending single-tap toggle when gestures is switched off mid-flight`, async () => {
        vi.useFakeTimers();
        try {
            const VideoViewer = await importVideoViewer();
            const { container, rerender } = render(
                <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
            );
            const wrapper = container.querySelector<HTMLElement>(`.VideoViewer`)!;
            const video = container.querySelector(`video`)!;
            const toolbar = container.querySelector(`[role="toolbar"]`)!;
            await startPlayback(video);
            act(() => {
                touchTapAt(wrapper, 150);
            });
            act(() => {
                vi.advanceTimersByTime(260);
            });
            expect(toolbar).toHaveAttribute(`inert`);

            // This tap schedules a delayed SHOW toggle…
            act(() => {
                touchTapAt(wrapper, 150);
            });
            // …but the feature is switched off before it can fire.
            rerender(<VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />);
            act(() => {
                vi.advanceTimersByTime(300);
            });
            expect(toolbar).toHaveAttribute(`inert`);
        } finally {
            vi.useRealTimers();
        }
    });

    it(`owns touch actions on the surface only while a touch feature is enabled`, async () => {
        const VideoViewer = await importVideoViewer();
        const swipe = render(
            <VideoViewer
                src={`https://example.test/clip.mp4`}
                mimeType={`video/mp4`}
                swipeFullscreen
            />
        );
        const swipeWrapper = swipe.container.querySelector(`.VideoViewer`)!;
        expect(swipeWrapper.className).toContain(`touch-none`);
        expect(swipeWrapper.className).not.toContain(`touch-manipulation`);
        swipe.unmount();

        const taps = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} gestures />
        );
        const tapsWrapper = taps.container.querySelector(`.VideoViewer`)!;
        expect(tapsWrapper.className).toContain(`touch-manipulation`);
        expect(tapsWrapper.className).not.toContain(`touch-none`);
        taps.unmount();

        const legacy = render(
            <VideoViewer src={`https://example.test/clip.mp4`} mimeType={`video/mp4`} />
        );
        const legacyWrapper = legacy.container.querySelector(`.VideoViewer`)!;
        expect(legacyWrapper.className).not.toContain(`touch-none`);
        expect(legacyWrapper.className).not.toContain(`touch-manipulation`);
        legacy.unmount();
    });
});
