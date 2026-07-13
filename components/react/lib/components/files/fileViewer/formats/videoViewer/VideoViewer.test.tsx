import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
        const wrapper = container.querySelector(`.VideoViewer`)!;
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
            const wrapper = container.querySelector(`.VideoViewer`)!;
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
            const wrapper = container.querySelector(`.VideoViewer`)!;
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
