import "@testing-library/jest-dom/vitest";
import userEvent from "@testing-library/user-event";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import AudioPlayer, { type AudioPlayerHandle } from "./AudioPlayer";

// jsdom doesn't implement HTMLMediaElement.play/pause/load; stub them so the
// component's `audioEl.play()` / `audioEl.load()` calls don't throw, and so
// our tests can observe the resulting `play` / `pause` events.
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
    // The global vitest setup also stubs ResizeObserver via `vi.fn()`, but
    // the way `vi.fn()` interacts with `new` in some setups can leave `obs`
    // as the empty constructor `this` instead of the mock's return value.
    // Re-stub here with a plain class so `new ResizeObserver()` reliably
    // yields an instance whose `observe`/`disconnect` are callable.
    class StubResizeObserver {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
    }
    (globalThis as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
        StubResizeObserver as unknown as typeof ResizeObserver;
});

afterEach(() => {
    vi.restoreAllMocks();
});

const TEST_SRC = `https://example.test/track.mp3`;

const dispatchMediaEvent = (audio: HTMLAudioElement, type: string): void => {
    act(() => {
        audio.dispatchEvent(new Event(type));
    });
};

const fakeAudioWithDuration = (audio: HTMLAudioElement, duration: number): void => {
    Object.defineProperty(audio, `duration`, {
        configurable: true,
        value: duration
    });
    dispatchMediaEvent(audio, `loadedmetadata`);
};

describe(`AudioPlayer`, () => {
    it(`renders the bar variant by default`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const root = container.querySelector(`[data-testid="audio-player"]`);
        expect(root).toBeInTheDocument();
        expect(root).toHaveAttribute(`data-variant`, `bar`);
    });

    it(`renders the card variant when variant="card"`, () => {
        const { container } = render(
            <AudioPlayer src={TEST_SRC} variant={`card`} title={`Test`} subtitle={`Artist`} />
        );
        const root = container.querySelector(`[data-testid="audio-player"]`);
        expect(root).toHaveAttribute(`data-variant`, `card`);
        expect(screen.getByText(`Test`)).toBeInTheDocument();
        expect(screen.getByText(`Artist`)).toBeInTheDocument();
    });

    it(`shows Play when paused and Pause when playing`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);

        expect(screen.getByRole(`button`, { name: `Play` })).toBeInTheDocument();
        dispatchMediaEvent(audio, `play`);
        expect(screen.getByRole(`button`, { name: `Pause` })).toBeInTheDocument();
        dispatchMediaEvent(audio, `pause`);
        expect(screen.getByRole(`button`, { name: `Play` })).toBeInTheDocument();
    });

    it(`clicking play triggers audio.play()`, async () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        const playSpy = vi.spyOn(audio, `play`);

        await act(async () => {
            fireEvent.click(screen.getByRole(`button`, { name: `Play` }));
        });
        expect(playSpy).toHaveBeenCalledOnce();
    });

    // Stummschalten liegt jetzt IM Lautstaerke-Popover, nicht mehr direkt in
    // der Leiste. Grund: Der Regler stand dauerhaft daneben und nahm der
    // Zeitleiste rund 80 px — an jeder Breite. Der Knopf oeffnet, im Popover
    // liegen Stummschalten und Lautstaerke beieinander.
    it(`clicking mute toggles the audio element's muted flag`, async () => {
        const user = userEvent.setup();
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);

        await user.click(screen.getByTestId(`audio-volume-trigger`));
        await user.click(await screen.findByRole(`button`, { name: `Mute` }));
        expect(audio.muted).toBe(true);
        // After mute, the same button is relabelled Unmute.
        await user.click(screen.getByRole(`button`, { name: `Unmute` }));
        expect(audio.muted).toBe(false);
    });

    // Ein Player steht in sehr verschiedenen Umgebungen. In einer
    // Sprachnachricht will niemand die Aufnahme herunterladen oder ihre
    // Geschwindigkeit aendern — dort sind diese Knoepfe nur Platz, der der
    // Zeitleiste fehlt. In einer Mediathek sind sie das Wichtigste.
    //
    // Die Entscheidung gehoert deshalb dem Aufrufer und nicht einem
    // Bildschirm-Breakpoint: Wie breit der Player wirklich ist, weiss nur er.
    it(`blendet einzelne Bedienelemente auf Wunsch aus`, () => {
        const { container, rerender } = render(<AudioPlayer src={TEST_SRC} />);
        // Vollausstattung: alles da.
        expect(screen.getByTestId(`audio-volume-trigger`)).toBeInTheDocument();
        expect(container.querySelector(`[data-testid="audio-time"]`)).not.toBeNull();

        rerender(
            <AudioPlayer
                src={TEST_SRC}
                hiddenControls={[`volume`, `rate`, `download`, `time`]}
            />
        );
        expect(screen.queryByTestId(`audio-volume-trigger`)).toBeNull();
        expect(container.querySelector(`[data-testid="audio-time"]`)).toBeNull();
        // Das Wesentliche bleibt: Abspielen und die Zeitleiste. In der
        // `bar`-Variante ist Letztere die Wellenform (ein `slider`), nicht der
        // einfache Regler der `minimal`-Variante.
        expect(
            screen.getAllByRole(`slider`).length,
            `die Zeitleiste darf nie verschwinden`
        ).toBeGreaterThan(0);
    });

    // Der Lautstaerkeregler lag dauerhaft neben dem Knopf und verschwand nur
    // unterhalb eines BILDSCHIRM-Breakpoints. Jetzt liegt er im Popover und ist
    // erst nach einem Klick da — die Zeitleiste bekommt den Platz.
    it(`zeigt den Lautstaerkeregler erst nach einem Klick auf den Knopf`, async () => {
        const user = userEvent.setup();
        render(<AudioPlayer src={TEST_SRC} />);

        expect(
            screen.queryByTestId(`audio-volume-slider`),
            `der Regler darf die Leiste nicht dauerhaft belegen`
        ).toBeNull();

        await user.click(screen.getByTestId(`audio-volume-trigger`));
        expect(await screen.findByTestId(`audio-volume-slider`)).toBeInTheDocument();
        // Und das Stummschalten liegt gleich daneben.
        expect(screen.getByRole(`button`, { name: `Mute` })).toBeInTheDocument();
    });

    it(`renders the duration once metadata is loaded`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 75); // 1:15

        const time = container.querySelector(`[data-testid="audio-time"]`);
        expect(time?.textContent).toContain(`1:15`);
    });

    it(`Space key on the root toggles playback`, async () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        const playSpy = vi.spyOn(audio, `play`);
        const root = container.querySelector(
            `[data-testid="audio-player"]`
        ) as HTMLElement;

        root.focus();
        await act(async () => {
            fireEvent.keyDown(root, { key: ` ` });
        });
        expect(playSpy).toHaveBeenCalled();
    });

    it(`ArrowRight skips forward by the seek step`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 120);

        const root = container.querySelector(
            `[data-testid="audio-player"]`
        ) as HTMLElement;
        root.focus();
        fireEvent.keyDown(root, { key: `ArrowRight` });
        // Default skip is 5 s
        expect(audio.currentTime).toBeCloseTo(5);
    });

    it(`ArrowUp raises the volume by one step`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        act(() => {
            audio.volume = 0.5;
            audio.dispatchEvent(new Event(`volumechange`));
        });

        const root = container.querySelector(
            `[data-testid="audio-player"]`
        ) as HTMLElement;
        root.focus();
        act(() => {
            fireEvent.keyDown(root, { key: `ArrowUp` });
        });
        expect(audio.volume).toBeCloseTo(0.6);
    });

    it(`renders a waveform slider with progress=0 by default`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const wave = container.querySelector(`[data-testid="audio-waveform"]`);
        expect(wave).toBeInTheDocument();
        expect(wave).toHaveAttribute(`aria-valuenow`, `0`);
    });

    it(`accepts custom string overrides`, () => {
        render(
            <AudioPlayer
                src={TEST_SRC}
                strings={{ play: `Lecture`, mute: `Couper le son` }}
            />
        );
        expect(screen.getByRole(`button`, { name: `Lecture` })).toBeInTheDocument();
        // Die Stummschalt-Beschriftung sitzt im Popover — der Ausloeser traegt
        // die Beschriftung „Lautstaerke".
        expect(screen.getByTestId(`audio-volume-trigger`)).toBeInTheDocument();
    });

    it(`surfaces an error row when the media element emits error`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        Object.defineProperty(audio, `error`, {
            configurable: true,
            value: { code: 3 } as MediaError
        });
        dispatchMediaEvent(audio, `error`);
        expect(screen.getByRole(`alert`)).toHaveTextContent(`Playback failed`);
        expect(screen.getByRole(`button`, { name: `Retry` })).toBeInTheDocument();
    });

    it(`uses provided peaks instead of the procedural waveform`, () => {
        // Two players with very different seeds should still share the same
        // bar layout if explicit peaks are passed.
        const peaks = [0.2, 0.5, 0.8, 0.4, 0.1];
        const { container: a } = render(
            <AudioPlayer src={`https://a.test/a.mp3`} peaks={peaks} />
        );
        const { container: b } = render(
            <AudioPlayer src={`https://z.test/z.mp3`} peaks={peaks} />
        );
        const aBars = a.querySelectorAll(
            `[data-testid="audio-waveform"] > span`
        );
        const bBars = b.querySelectorAll(
            `[data-testid="audio-waveform"] > span`
        );
        expect(aBars.length).toBe(peaks.length);
        expect(bBars.length).toBe(peaks.length);
    });

    it(`seeks proportionally when the waveform is clicked (regression for the explicit-peaks slack bug)`, () => {
        // Prior bug: bars used a fixed pixel width and the wrapper was
        // wider than the cumulative bar width, so clicks near the right
        // edge of the bars mapped to a ratio < 1. Now bars stretch to
        // fill the wrapper, so a click at 75 % of the wrapper width must
        // seek to 75 % of the duration regardless of the bar count.
        const { container } = render(
            <AudioPlayer src={TEST_SRC} peaks={[0.1, 0.5, 0.9, 0.4, 0.2]} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 100);

        const wave = container.querySelector(
            `[data-testid="audio-waveform"]`
        ) as HTMLElement;
        // jsdom returns a zero-size rect by default; fake one so the seek
        // math has real bounds to project onto.
        wave.getBoundingClientRect = () => ({
            x: 0,
            y: 0,
            top: 0,
            left: 0,
            right: 400,
            bottom: 40,
            width: 400,
            height: 40,
            toJSON: () => undefined
        });

        // Click at 75 % of the wrapper — should seek to 75 % of 100 s = 75 s.
        act(() => {
            fireEvent.pointerDown(wave, {
                clientX: 300,
                clientY: 20,
                pointerId: 1
            });
        });
        // pointerDown only pins scrubProgress for visual feedback; the seek
        // commits to audio.currentTime on pointerUp (commit-on-release design).
        act(() => {
            fireEvent.pointerUp(wave, { clientX: 300, clientY: 20, pointerId: 1 });
        });
        expect(audio.currentTime).toBeCloseTo(75, 1);
    });

    it(`renders the minimal variant with a slider instead of a waveform`, () => {
        const { container } = render(
            <AudioPlayer src={TEST_SRC} variant={`minimal`} />
        );
        const root = container.querySelector(`[data-testid="audio-player"]`);
        expect(root).toHaveAttribute(`data-variant`, `minimal`);
        // Minimal variant must not render the waveform — the seek
        // affordance is a plain shadcn Slider so the visual chrome is
        // intentionally lighter.
        expect(
            container.querySelector(`[data-testid="audio-waveform"]`)
        ).toBeNull();
        // The play button + at least one slider thumb must be present.
        // Radix Slider doesn't propagate aria-label to the thumb, so we
        // count by role rather than name (the minimal variant renders
        // two thumbs: seek + volume).
        expect(screen.getByRole(`button`, { name: `Play` })).toBeInTheDocument();
        expect(screen.getAllByRole(`slider`).length).toBeGreaterThanOrEqual(1);
    });

    it(`minimal variant slider seeks the audio element when dragged`, () => {
        const { container } = render(
            <AudioPlayer src={TEST_SRC} variant={`minimal`} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 200);

        // Locate the seek slider by its stable data-testid so the test
        // doesn't silently re-target the volume slider if the rendering
        // order ever changes.
        const seekRoot = container.querySelector(
            `[data-testid="audio-seek-slider"]`
        ) as HTMLElement;
        const seekThumb = seekRoot.querySelector(
            `[role="slider"]`
        ) as HTMLElement;
        act(() => {
            seekThumb.focus();
            fireEvent.keyDown(seekThumb, { key: `End` });
        });
        // End jumps to max — should map to ratio 1 → duration 200.
        expect(audio.currentTime).toBeCloseTo(200, 1);
    });

    it(`forwards an imperative handle that can seek the audio element`, () => {
        // External callers (e.g. the Lyrics demo) need to drive the
        // audio element without touching it directly. The ref exposes
        // a `seekTo` that mirrors the internal seek path.
        const handleRef = createRef<AudioPlayerHandle>();
        const { container } = render(
            <AudioPlayer ref={handleRef} src={TEST_SRC} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 240);

        expect(handleRef.current).not.toBeNull();
        const handle = handleRef.current;
        if (!handle) throw new Error(`handle was not attached`);
        act(() => {
            handle.seekTo(96);
        });
        expect(audio.currentTime).toBeCloseTo(96, 1);
        // Handle also exposes the underlying element for advanced
        // consumers that need to read currentTime/duration directly.
        expect(handle.getElement()).toBe(audio);
        expect(handle.getDuration()).toBeCloseTo(240, 1);
    });

    it(`imperative seek clamps within [0, duration]`, () => {
        const handleRef = createRef<AudioPlayerHandle>();
        const { container } = render(
            <AudioPlayer ref={handleRef} src={TEST_SRC} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 60);

        const handle = handleRef.current;
        if (!handle) throw new Error(`handle was not attached`);
        act(() => {
            handle.seekTo(-100);
        });
        expect(audio.currentTime).toBe(0);
        act(() => {
            handle.seekTo(1e6);
        });
        expect(audio.currentTime).toBeCloseTo(60, 1);
    });

    it(`imperative seek ignores non-finite values`, () => {
        const handleRef = createRef<AudioPlayerHandle>();
        const { container } = render(
            <AudioPlayer ref={handleRef} src={TEST_SRC} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 60);
        audio.currentTime = 42;

        const handle = handleRef.current;
        if (!handle) throw new Error(`handle was not attached`);
        act(() => {
            handle.seekTo(Number.NaN);
        });
        // NaN/Infinity must not produce an `audio.currentTime = NaN`
        // assignment — browsers throw on that. Position stays put.
        expect(audio.currentTime).toBe(42);
        act(() => {
            handle.seekTo(Number.POSITIVE_INFINITY);
        });
        expect(audio.currentTime).toBe(42);
    });

    it(`imperative seek before metadata only clamps negatives, not positives`, () => {
        // Before `loadedmetadata`, duration is NaN. We must not over-clamp:
        // a request to "seek to 120 s" should pass through so the browser
        // can resolve it once metadata arrives. Negatives still pin to 0
        // because they are always invalid.
        const handleRef = createRef<AudioPlayerHandle>();
        const { container } = render(
            <AudioPlayer ref={handleRef} src={TEST_SRC} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);

        const handle = handleRef.current;
        if (!handle) throw new Error(`handle was not attached`);
        act(() => {
            handle.seekTo(-5);
        });
        expect(audio.currentTime).toBe(0);
        act(() => {
            handle.seekTo(120);
        });
        expect(audio.currentTime).toBeCloseTo(120, 1);
    });

    it(`imperative play/pause drive the underlying audio element`, async () => {
        const handleRef = createRef<AudioPlayerHandle>();
        const { container } = render(
            <AudioPlayer ref={handleRef} src={TEST_SRC} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        const playSpy = vi.spyOn(audio, `play`);
        const pauseSpy = vi.spyOn(audio, `pause`);

        const handle = handleRef.current;
        if (!handle) throw new Error(`handle was not attached`);
        await act(async () => {
            await handle.play();
        });
        expect(playSpy).toHaveBeenCalledOnce();

        act(() => {
            handle.pause();
        });
        expect(pauseSpy).toHaveBeenCalledOnce();
    });

    it(`imperative getCurrentTime reflects the audio element's position`, () => {
        const handleRef = createRef<AudioPlayerHandle>();
        const { container } = render(
            <AudioPlayer ref={handleRef} src={TEST_SRC} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 300);

        const handle = handleRef.current;
        if (!handle) throw new Error(`handle was not attached`);
        expect(handle.getCurrentTime()).toBe(0);
        act(() => {
            handle.seekTo(123);
        });
        expect(handle.getCurrentTime()).toBeCloseTo(123, 1);
    });

    it(`imperative getDuration returns 0 before metadata loads`, () => {
        const handleRef = createRef<AudioPlayerHandle>();
        render(<AudioPlayer ref={handleRef} src={TEST_SRC} />);
        const handle = handleRef.current;
        if (!handle) throw new Error(`handle was not attached`);
        // jsdom's HTMLMediaElement.duration is NaN before metadata. The
        // handle promises a numeric default.
        expect(handle.getDuration()).toBe(0);
    });

    it(`imperative handle is stable across renders`, () => {
        const handleRef = createRef<AudioPlayerHandle>();
        const { rerender } = render(
            <AudioPlayer ref={handleRef} src={TEST_SRC} />
        );
        const first = handleRef.current;
        rerender(<AudioPlayer ref={handleRef} src={`${TEST_SRC}?v=2`} title={`renamed`} />);
        expect(handleRef.current).toBe(first);
    });

    it(`fires onTimeUpdate with currentTime and duration on timeupdate`, () => {
        const onTimeUpdate = vi.fn();
        const { container } = render(
            <AudioPlayer src={TEST_SRC} onTimeUpdate={onTimeUpdate} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 90);
        Object.defineProperty(audio, `currentTime`, {
            configurable: true,
            value: 12.5,
            writable: true
        });
        dispatchMediaEvent(audio, `timeupdate`);
        // Lyrics + similar consumers rely on this exact callback shape.
        expect(onTimeUpdate).toHaveBeenLastCalledWith(12.5, 90);
    });

    it(`fires onPlay, onPause, onEnded, onError on the matching media events`, () => {
        const onPlay = vi.fn();
        const onPause = vi.fn();
        const onEnded = vi.fn();
        const onError = vi.fn();
        const { container } = render(
            <AudioPlayer
                src={TEST_SRC}
                onPlay={onPlay}
                onPause={onPause}
                onEnded={onEnded}
                onError={onError}
            />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);

        dispatchMediaEvent(audio, `play`);
        expect(onPlay).toHaveBeenCalledOnce();
        dispatchMediaEvent(audio, `pause`);
        expect(onPause).toHaveBeenCalledOnce();
        dispatchMediaEvent(audio, `ended`);
        expect(onEnded).toHaveBeenCalledOnce();
        Object.defineProperty(audio, `error`, {
            configurable: true,
            value: { code: 2 } as MediaError
        });
        dispatchMediaEvent(audio, `error`);
        expect(onError).toHaveBeenCalledOnce();
        expect(onError).toHaveBeenLastCalledWith({ code: 2 });
    });

    it(`re-renders with a fresh onTimeUpdate prop call the new callback`, () => {
        // Regression for the listener-rebind fix: the audio-event effect
        // intentionally depends on `[]`, with callback props captured via
        // a ref. The previous implementation forced 11 listener re-binds
        // on every parent render of inline callbacks.
        const first = vi.fn();
        const second = vi.fn();
        const { container, rerender } = render(
            <AudioPlayer src={TEST_SRC} onTimeUpdate={first} />
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 60);

        rerender(<AudioPlayer src={TEST_SRC} onTimeUpdate={second} />);
        Object.defineProperty(audio, `currentTime`, {
            configurable: true,
            value: 7,
            writable: true
        });
        dispatchMediaEvent(audio, `timeupdate`);
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledOnce();
    });

    it(`Retry button reloads the source and clears the error state`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        const loadSpy = vi.spyOn(audio, `load`);
        Object.defineProperty(audio, `error`, {
            configurable: true,
            value: { code: 3 } as MediaError
        });
        dispatchMediaEvent(audio, `error`);

        // Error row visible.
        expect(screen.getByRole(`alert`)).toBeInTheDocument();
        fireEvent.click(screen.getByRole(`button`, { name: `Retry` }));
        expect(loadSpy).toHaveBeenCalledOnce();

        // After the source recovers, dispatching `playing` (or
        // `loadedmetadata` with cleared error) removes the alert. We
        // mirror the recovery path: clear `audio.error` and fire
        // `loadedmetadata` which the component uses to reset `error`.
        Object.defineProperty(audio, `error`, {
            configurable: true,
            value: null
        });
        dispatchMediaEvent(audio, `loadedmetadata`);
        expect(screen.queryByRole(`alert`)).toBeNull();
    });

    it(`does not display a duration when the source is streaming (Infinity)`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        Object.defineProperty(audio, `duration`, {
            configurable: true,
            value: Number.POSITIVE_INFINITY
        });
        dispatchMediaEvent(audio, `loadedmetadata`);
        // `formatAudioTimestamp(0)` is rendered for both sides of the
        // slash; we just confirm there is no `Infinity:` text.
        const time = container.querySelector(`[data-testid="audio-time"]`);
        expect(time?.textContent ?? ``).not.toContain(`Infinity`);
    });

    it(`ArrowLeft at currentTime=0 keeps the position non-negative`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 120);
        const root = container.querySelector(
            `[data-testid="audio-player"]`
        ) as HTMLElement;
        root.focus();
        fireEvent.keyDown(root, { key: `ArrowLeft` });
        expect(audio.currentTime).toBe(0);
    });

    it(`waveform click is mirrored in RTL so clicks aren't inverted`, () => {
        // Regression: with `dir="rtl"` the flex bars render right-to-left,
        // so bar 0 (and "progress = 0") sits at the visual right edge. A
        // click near the right edge must seek to ~0%, not ~100%.
        const { container } = render(
            <div dir={`rtl`}>
                <AudioPlayer src={TEST_SRC} peaks={[0.2, 0.5, 0.8, 0.4, 0.1]} />
            </div>
        );
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 100);

        const wave = container.querySelector(
            `[data-testid="audio-waveform"]`
        ) as HTMLElement;
        wave.getBoundingClientRect = () => ({
            x: 0,
            y: 0,
            top: 0,
            left: 0,
            right: 400,
            bottom: 40,
            width: 400,
            height: 40,
            toJSON: () => undefined
        });

        // Click at 75% from rect.left (i.e. only 25% from the visual
        // right edge, which is where progress starts in RTL). Should
        // seek to 25% of duration = 25 s.
        act(() => {
            fireEvent.pointerDown(wave, {
                clientX: 300,
                clientY: 20,
                pointerId: 1
            });
        });
        // Commit on release (commit-on-release design).
        act(() => {
            fireEvent.pointerUp(wave, { clientX: 300, clientY: 20, pointerId: 1 });
        });
        expect(audio.currentTime).toBeCloseTo(25, 1);
    });

    it(`waveform slider is focusable and seeks on arrow / Home / End keys`, () => {
        // Regression for the a11y gap: the waveform advertises role="slider"
        // but was neither focusable nor keyboard-operable. It must now sit in
        // the tab order and respond to the WAI-ARIA slider keys.
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 100);

        const wave = container.querySelector(
            `[data-testid="audio-waveform"]`
        ) as HTMLElement;
        expect(wave).toHaveAttribute(`tabindex`, `0`);

        act(() => {
            wave.focus();
            fireEvent.keyDown(wave, { key: `ArrowRight` });
        });
        // 5 % step of a 100 s track → 5 s.
        expect(audio.currentTime).toBeCloseTo(5, 1);

        act(() => {
            fireEvent.keyDown(wave, { key: `End` });
        });
        expect(audio.currentTime).toBeCloseTo(100, 1);

        act(() => {
            fireEvent.keyDown(wave, { key: `Home` });
        });
        expect(audio.currentTime).toBe(0);
    });

    it(`disabled waveform (error state) is removed from the tab order`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        Object.defineProperty(audio, `error`, {
            configurable: true,
            value: { code: 3 } as MediaError
        });
        dispatchMediaEvent(audio, `error`);
        const wave = container.querySelector(
            `[data-testid="audio-waveform"]`
        ) as HTMLElement;
        // A disabled seek surface must not be a keyboard tab stop.
        expect(wave).not.toHaveAttribute(`tabindex`);
    });

    it(`keeps status listeners live after a variant change (no orphaned <audio>)`, () => {
        // Regression for the mount-only listener bug: switching variant
        // reconciles the shared <audio> at a different child index. Without a
        // stable key + element-keyed listener effect the element remounted and
        // every status listener stayed bound to the dead node, freezing the
        // UI. Assert the element identity is preserved AND timeupdate still
        // drives the visible timestamp after the switch.
        const { container, rerender } = render(
            <AudioPlayer src={TEST_SRC} variant={`bar`} />
        );
        const audioBefore = container.querySelector(`audio`);
        if (!audioBefore) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audioBefore, 100);

        rerender(<AudioPlayer src={TEST_SRC} variant={`card`} />);
        const audioAfter = container.querySelector(`audio`);
        // Stable key: React reuses the very same DOM node across variants.
        expect(audioAfter).toBe(audioBefore);

        Object.defineProperty(audioAfter, `currentTime`, {
            configurable: true,
            value: 42,
            writable: true
        });
        dispatchMediaEvent(audioAfter as HTMLAudioElement, `timeupdate`);
        const time = container.querySelector(`[data-testid="audio-time"]`);
        expect(time?.textContent).toContain(`0:42`);
    });

    it(`ArrowRight near duration clamps to duration`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 60);
        audio.currentTime = 58;
        const root = container.querySelector(
            `[data-testid="audio-player"]`
        ) as HTMLElement;
        root.focus();
        fireEvent.keyDown(root, { key: `ArrowRight` });
        // SEEK_STEP is 5; from 58 we'd hit 63, must clamp to duration 60.
        expect(audio.currentTime).toBeCloseTo(60, 1);
    });
    // Die urspruengliche Fassung dieses Tests hielt fest, dass der
    // Stummschalt-Knopf nie in einem `hidden`-Container stecken darf — damals
    // lagen Knopf und Regler nebeneinander in der Leiste, und der Regler
    // verschwand unterhalb des `sm`-Breakpoints.
    //
    // Diese Aussage ist bewusst aufgegeben. Sie hing an der falschen Groesse:
    // Massgeblich ist die Breite des PLAYERS, nicht die des Bildschirms. Eine
    // schmale Sprechblase auf einem grossen Monitor zeigte den Regler weiter
    // und nahm der Zeitleiste den Platz, den sie zum Bedienen braucht.
    //
    // Jetzt entscheiden Container-Queries: Unterhalb von 16rem bleibt nur
    // Abspielen und die Leiste. Genau das wird hier geprueft — dass die
    // Bedingung am CONTAINER haengt und nicht am Viewport. jsdom rechnet keine
    // Container-Queries aus, die Struktur ist deshalb das Pruefbare.
    it(`macht die Nebenbedienung von der Container-Breite abhaengig, nicht vom Viewport (i=72)`, () => {
        render(<AudioPlayer src={TEST_SRC} />);
        const trigger = screen.getByTestId(`audio-volume-trigger`);
        const huelle = trigger.closest(`div.hidden`);

        expect(huelle, `die Nebenbedienung muss bei wenig Platz weichen koennen`).not.toBeNull();
        expect(
            huelle!.className,
            `die Bedingung muss am Container haengen (@[…]), nicht am Viewport (sm:)`
        ).toMatch(/@\[\d+rem\]:/);
        expect(huelle!.className).not.toMatch(/\bsm:/);

        // Und der Player selbst muss ein Container sein, sonst greift nichts.
        expect(screen.getByTestId(`audio-player`).className).toContain(`@container`);
    });

    it(`waveform pointerDown alone does not commit to audio.currentTime (i=92)`, () => {
        // Regression: previously onSeek was wired directly to seekTo, so every
        // pointermove during a waveform drag issued a range request. Now only
        // onSeekCommit (fired on pointerUp) writes to currentTime.
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 100);

        const wave = container.querySelector(
            `[data-testid="audio-waveform"]`
        ) as HTMLElement;
        wave.getBoundingClientRect = () => ({
            x: 0, y: 0, top: 0, left: 0,
            right: 400, bottom: 40, width: 400, height: 40,
            toJSON: () => undefined
        });

        act(() => {
            fireEvent.pointerDown(wave, { clientX: 200, clientY: 20, pointerId: 1 });
        });
        // pointerDown should NOT seek — only set scrubProgress.
        expect(audio.currentTime).toBe(0);

        act(() => {
            fireEvent.pointerUp(wave, { clientX: 200, clientY: 20, pointerId: 1 });
        });
        // pointerUp commits the seek to 50 % of 100 s = 50 s.
        expect(audio.currentTime).toBeCloseTo(50, 1);
    });

    it(`resets currentTime and duration when src changes (i=93)`, () => {
        // Regression: the event-listener effect keyed only on the audio
        // element identity, not on src. When src changed without remounting
        // the audio element, the previous track's time and duration stayed
        // on screen until loadedmetadata fired for the new source — which
        // never happens with preload="none" until the user presses play.
        const { container, rerender } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);

        // Simulate a fully loaded first track.
        fakeAudioWithDuration(audio, 120);
        Object.defineProperty(audio, `currentTime`, {
            configurable: true,
            value: 60,
            writable: true
        });
        dispatchMediaEvent(audio, `timeupdate`);
        const time = container.querySelector(`[data-testid="audio-time"]`);
        expect(time?.textContent).toContain(`1:00`);

        // Switch to a new source — status should reset immediately.
        rerender(<AudioPlayer src={`https://example.test/new-track.mp3`} />);
        // Both currentTime and duration reset to 0:00 without waiting for
        // loadedmetadata from the new source.
        expect(time?.textContent).not.toContain(`1:00`);
        expect(time?.textContent).toContain(`0:00`);
    });


    // Die Anzeige sprang im Sekundentakt und riss die ganze Zeile mit.
    //
    // `tabular-nums` steht zwar an der Klasse, setzt aber nur
    // `font-variant-numeric` — ob das wirkt, entscheidet die SCHRIFT. Libre
    // Franklin (das Standardgesicht in firstdorsal) hat keine Tabellenziffern.
    // Im Browser gemessen: „0:00" ist 27,26 px breit, „0:11" nur 21,91 px, und
    // die breiteste Ziffer ist die `0` (8,26 px gegen 5,58 px fuer die `1`).
    //
    // Deshalb liegt hinter jedem Zeitwert ein unsichtbarer Platzhalter
    // GLEICHER FORM, der nur aus Nullen besteht: Er ist nie schmaler als der
    // Wert davor und haelt die Breite konstant, ganz ohne Schriftmerkmal.
    // jsdom rechnet kein Layout — geprueft wird deshalb, dass der Platzhalter
    // da ist und die richtige Form hat.
    it(`haelt die Zeitanzeige mit einem Nullen-Platzhalter auf konstanter Breite`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);
        fakeAudioWithDuration(audio, 98); // 1:38

        const time = container.querySelector(`[data-testid="audio-time"]`);
        const platzhalter = [...(time?.querySelectorAll(`.invisible`) ?? [])].map(
            (e) => e.textContent
        );

        expect(
            platzhalter.length,
            `beide Zeitwerte brauchen einen Platzhalter, nicht nur einer`
        ).toBe(2);
        for (const p of platzhalter) {
            expect(p, `Platzhalter fehlt`).toBeTruthy();
            expect(
                /^[0:]+$/.test(p!),
                `der Platzhalter darf nur aus Nullen und Doppelpunkten bestehen, ist aber "${p}"`
            ).toBe(true);
        }
        // Gleiche Form wie der echte Wert: 1:38 -> 0:00
        expect(platzhalter[1]).toBe(`0:00`);
        expect(time?.textContent).toContain(`1:38`);
    });

    // Eine gerade aufgenommene Sprachnachricht zeigte als Gesamtlaenge
    // dauerhaft „0:00" — bis die Seite neu geladen wurde.
    //
    // Ursache: `MediaRecorder` schreibt WebM als Datenstrom. Zum Zeitpunkt des
    // Kopfes ist die Laenge unbekannt und wird spaeter nicht nachgetragen, der
    // Browser meldet `duration === Infinity`. Der Player machte daraus `0`.
    //
    // Der uebliche Weg, die echte Laenge zu erfahren: einmal weit hinter das
    // Ende springen. Der Browser liest bis ans Ende, kennt die Dauer und meldet
    // sie; danach wird die Position zurueckgesetzt.
    it(`ermittelt die Dauer nach, wenn die Quelle keine mitbringt (Infinity)`, () => {
        const { container } = render(<AudioPlayer src={TEST_SRC} />);
        const audio = container.querySelector(`audio`);
        if (!audio) throw new Error(`audio element missing`);

        // Aufnahme ohne Laengenangabe.
        let gemeldeteDauer = Infinity;
        Object.defineProperty(audio, `duration`, {
            configurable: true,
            get: () => gemeldeteDauer
        });
        let position = 0;
        Object.defineProperty(audio, `currentTime`, {
            configurable: true,
            get: () => position,
            set: (v: number) => {
                position = v;
                // Der Browser klemmt den Sprung ans Ende und kennt danach die
                // Dauer — genau dieses Verhalten wird hier nachgestellt.
                if (v > 1e9) {
                    gemeldeteDauer = 7.5;
                    position = 7.5;
                    fireEvent.timeUpdate(audio);
                }
            }
        });

        fireEvent.loadedMetadata(audio);

        const time = container.querySelector(`[data-testid="audio-time"]`);
        expect(
            time?.textContent,
            `die Gesamtlaenge muss nach der Messung stimmen, nicht 0:00 bleiben`
        ).toContain(`0:07`);
        // Und die Abspielposition steht wieder am Anfang, nicht am Ende.
        expect(position, `die Sprungposition darf nicht stehen bleiben`).toBe(0);
    });
});
