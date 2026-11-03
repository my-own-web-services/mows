import { AlertTriangle, Loader2, Pause, Play } from "lucide-react";
import * as React from "react";
import {
    PureComponent,
    createRef,
    type CSSProperties,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
    type ReactNode
} from "react";
import { cn } from "../../../../../lib/utils";
import { log } from "../../../../../lib/logging";
import { MowsContext } from "../../../../../lib/mowsContext/MowsContext";
import { Button } from "../../../../ui/button";
import ControlBar from "./ControlBar";
import { VideoFrameGrabber } from "./frameGrabber";
import {
    GESTURE_BURST_RESET_MS,
    GESTURE_SEEK_STEP_SECONDS,
    GESTURE_SINGLE_TAP_DELAY_MS,
    type GestureTrackerState,
    type SeekSide,
    initialGestureTrackerState,
    lockLandscapeIfSupported,
    resolveGestureAction,
    resolveVerticalSwipe,
    unlockOrientationIfSupported
} from "./gestures";
import PersistentProgressBar from "./PersistentProgressBar";
import { resolveVideoKeyAction } from "./keyboard";
import { isVideoMimeType } from "./mimeType";
import {
    DEFAULT_STRINGS,
    type Chapter,
    type ImageTrackOption,
    type PlayerStatus,
    type TextTrackOption,
    type ThumbnailFrame,
    type VariantOption,
    type VideoViewerStrings
} from "./types";
import { ensurePolyfills, isShakaSupported, shaka, type ShakaPlayer } from "./shakaModule";

const CONTROL_AUTOHIDE_MS = 2500;
/** Window after a gesture-consumed touch interaction during which the
 * browser-synthesised focus/click/dblclick events are ignored by the
 * desktop surface handlers (covers the ~250 ms single-tap toggle and the
 * ~500 ms double-click threshold). */
const GESTURE_CLICK_GUARD_MS = 500;
const VOLUME_CLAMP_MIN = 0;
// HTMLMediaElement.volume is hard-capped at 1.0 by spec; anything above
// is delivered through a Web Audio GainNode. 4.0 (= 400 %) gives enough
// headroom to rescue genuinely quiet sources without sliding into the
// distortion-dominant zone. A DynamicsCompressorNode in the audio graph
// catches peaks so the higher gain stays usable.
const VOLUME_CLAMP_MAX = 4;

const clampVolume = (volume: number): number =>
    Math.max(VOLUME_CLAMP_MIN, Math.min(VOLUME_CLAMP_MAX, volume));

/** Substitute `{token}` placeholders in a translated template with the given
 * params. Unknown tokens are left verbatim so drift is visible, not silent. */
const interpolate = (template: string, params: Record<string, string | number>): string =>
    template.replace(/\{(\w+)\}/g, (_match, key: string) =>
        key in params ? String(params[key]) : `{${key}}`);

/**
 * Structured playback error. Kept as data (not a pre-formatted English
 * string) so the visible overlay text is produced from the merged, translated
 * `VideoViewerStrings` at render time — matching every other user-facing
 * string in the viewer.
 */
type VideoError =
    | { readonly kind: `shaka`; readonly code: number; readonly category: number }
    | { readonly kind: `media`; readonly code: number; readonly message: string }
    | { readonly kind: `message`; readonly message: string }
    | { readonly kind: `unknown` };

const formatVideoError = (error: VideoError, strings: VideoViewerStrings): string => {
    switch (error.kind) {
        case `shaka`:
            return interpolate(strings.errorShaka, {
                code: error.code,
                category: error.category
            });
        case `media`:
            return error.message || interpolate(strings.errorMedia, { code: error.code });
        case `message`:
            return error.message;
        case `unknown`:
            return strings.errorUnknown;
    }
};

const supportsPip = (): boolean =>
    typeof document !== `undefined` && `pictureInPictureEnabled` in document
        && Boolean((document as Document & { pictureInPictureEnabled: boolean }).pictureInPictureEnabled);

const initialStatus = (): PlayerStatus => ({
    playing: false,
    buffering: true,
    currentTime: 0,
    duration: 0,
    volume: 1,
    muted: false,
    playbackRate: 1,
    fullscreen: false,
    pictureInPicture: false,
    nativeFallback: false,
    textTracksVisible: false
});

export interface VideoViewerProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly src: string;
    readonly mimeType: string;
    /** Display name surfaced on the `<video>` element (aria-label + downloads). */
    readonly name?: string;
    /** Whether to attempt autoplay (muted-autoplay friendly). Defaults to false. */
    readonly autoplay?: boolean;
    /** Initial muted state. Defaults to false. */
    readonly muted?: boolean;
    /** Loop playback. */
    readonly loop?: boolean;
    /** Optional poster shown before playback starts. */
    readonly poster?: string;
    /** YouTube-style chapters. When provided, the seek bar renders a tick at
     * each chapter boundary and the hover/drag tooltip surfaces the
     * matching chapter title above the timestamp. Sorted by `startTime`
     * before rendering. */
    readonly chapters?: ReadonlyArray<Chapter>;
    /** Mobile-style touch gesture layer (YouTube app parity). Single tap
     * toggles control visibility after a ~250 ms disambiguation delay;
     * double-tapping the outer thirds seeks ±10 s with consecutive taps
     * accumulating (10/20/30…) inside an ~800 ms window and an ephemeral
     * indicator on the tapped side. Touch-only — mouse interaction is
     * untouched. Defaults to false. */
    readonly gestures?: boolean;
    /** Slim floating progress bar (position + buffered extent) that stays
     * visible while the control bar is hidden; tapping it reveals the
     * controls. The full interactive seek row takes over whenever the
     * controls are shown. Defaults to false. */
    readonly persistentProgress?: boolean;
    /** Vertical touch swipes drive fullscreen: swipe up enters fullscreen
     * and best-effort locks landscape via the Screen Orientation API
     * (silently skipped where unsupported); swiping down while THIS player
     * is in fullscreen exits it again. No effect for mouse pointers.
     * Defaults to false. */
    readonly swipeFullscreen?: boolean;
    /** Controlled autoplay-next flag shown by the switch in the control
     * cluster. The switch itself renders only when `onAutoplayNextChange` is
     * provided; persistence is the consumer's job. */
    readonly autoplayNext?: boolean;
    /** Presence gates the autoplay-next switch; receives each requested new
     * state so the parent can persist and feed it back via `autoplayNext`. */
    readonly onAutoplayNextChange?: (enabled: boolean) => void;
    /** Fired from the underlying video's `ended` event. */
    readonly onEnded?: () => void;
    /** Extra icon-button slot rendered at the head of the top-right control
     * cluster (consumers inject e.g. an info/metadata button). */
    readonly actions?: ReactNode;
    /** Override built-in English strings (used by consumers that own translation). */
    readonly strings?: Partial<VideoViewerStrings>;
}

interface VideoViewerState {
    readonly status: PlayerStatus;
    readonly variants: ReadonlyArray<VariantOption>;
    readonly textTracks: ReadonlyArray<TextTrackOption>;
    readonly imageTracks: ReadonlyArray<ImageTrackOption>;
    readonly autoVariantActive: boolean;
    readonly controlsVisible: boolean;
    readonly error: VideoError | null;
    /** Splash icon shown momentarily at the centre of the player when the
     * user toggles playback by clicking the surface. Cleared once the CSS
     * animation completes. Null when no splash is active. */
    readonly splash: `play` | `pause` | null;
    /** Monotonically increasing key so each splash starts a fresh CSS
     * animation even when the same icon would otherwise be reused. */
    readonly splashKey: number;
    /** Set once a media load fails while the `<video>` is in CORS mode
     * (`crossOrigin="anonymous"`). We then drop the `crossOrigin` attribute
     * and retry the load so cross-origin sources without CORS headers still
     * play — frame capture degrades gracefully afterwards. */
    readonly disableCaptureCors: boolean;
    /** Ephemeral "+10 s / −10 s" indicator shown on the tapped side by the
     * touch gesture layer. Null when no burst is running. */
    readonly gestureSeekIndicator:
        | { readonly side: SeekSide; readonly totalSeconds: number; readonly key: number }
        | null;
    /** Farthest buffered end (seconds) reported via `progress` /
     * `timeupdate` — drives the persistent progress bar's buffered fill. */
    readonly bufferedEnd: number;
}

const toVariantOption = (track: shaka.extern.Track): VariantOption => ({
    id: track.id,
    height: track.height,
    width: track.width,
    bandwidth: track.bandwidth,
    label: track.label ?? `${track.height ?? `?`}p`,
    active: track.active
});

const toTextTrackOption = (track: shaka.extern.TextTrack): TextTrackOption => ({
    id: track.id,
    language: track.language ?? ``,
    label: track.label ?? track.language ?? `?`,
    kind: track.kind ?? ``,
    active: track.active
});

const toImageTrackOption = (track: shaka.extern.ImageTrack): ImageTrackOption => ({
    id: track.id,
    width: track.width,
    height: track.height,
    bandwidth: track.bandwidth
});

const toThumbnailFrame = (t: shaka.extern.Thumbnail): ThumbnailFrame => ({
    uri: t.uris[0] ?? ``,
    width: t.width,
    height: t.height,
    sprite: t.sprite,
    positionX: t.positionX,
    positionY: t.positionY,
    imageWidth: t.imageWidth,
    imageHeight: t.imageHeight,
    startTime: t.startTime,
    duration: t.duration
});

export default class VideoViewer extends PureComponent<VideoViewerProps, VideoViewerState> {
    // Picks up translated control labels (`t.videoViewer.*`) when the
    // viewer is rendered inside a <MowsProvider>. Falls back to the
    // English DEFAULT_STRINGS otherwise; explicit `props.strings` wins.
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;
    private wrapperRef = createRef<HTMLDivElement>();
    private videoRef = createRef<HTMLVideoElement>();
    private player: ShakaPlayer | null = null;
    private cancelled = false;
    private hideTimer: ReturnType<typeof setTimeout> | null = null;
    /** Lazily-initialised fallback frame grabber for progressive video/* sources
     * that don't expose Shaka image tracks. We only mount the hidden video
     * once the consumer actually scrubs the seek bar — that's when the cost
     * starts to matter. */
    private frameGrabber: VideoFrameGrabber | null = null;
    private frameGrabberSrc: string | null = null;
    /** Lazily-allocated 160×90 canvas reused for `captureCurrentFrame`. */
    private liveCaptureCanvas: HTMLCanvasElement | null = null;
    private liveCaptureCtx: CanvasRenderingContext2D | null = null;
    /** Lazily-created Web Audio nodes used to boost volume above 1.0.
     * HTMLMediaElement.volume is hard-capped at 1.0, so values >1 route
     * through a GainNode instead. The AudioContext is owned by this
     * instance and closed on unmount. */
    private audioContext: AudioContext | null = null;
    private mediaElementSource: MediaElementAudioSourceNode | null = null;
    private compressorNode: DynamicsCompressorNode | null = null;
    private gainNode: GainNode | null = null;
    /** Once a captureCurrentFrame throws a SecurityError (the canvas is
     * tainted because the source isn't CORS-clean), short-circuit every
     * subsequent call. The seek-bar tile then falls back to the hidden
     * grabber or to timestamp-only — without spamming `(in promise)`
     * exceptions to the console on every drag tick. */
    private captureBlocked = false;
    /** Pure classifier state for the touch gesture layer (`gestures`). */
    private gestureTrackerState: GestureTrackerState = initialGestureTrackerState;
    /** Pending single-tap timer — fires the delayed control toggle unless a
     * second tap cancels it first (double-tap disambiguation). */
    private singleTapTimer: ReturnType<typeof setTimeout> | null = null;
    /** Fade-out timer for the ephemeral seek indicator (reset window). */
    private seekIndicatorTimer: ReturnType<typeof setTimeout> | null = null;
    /** Set when the gesture/swipe layer consumed a touch pointer so the
     * follow-up synthetic click must not ALSO toggle playback. */
    private suppressNextSurfaceClick = false;
    /** Timestamp of the last touch interaction consumed by the gesture/swipe
     * layer — guards the desktop focus/click/dblclick handlers against the
     * browser-synthesised event pair that follows a consumed tap. */
    private lastGestureActionAt = 0;
    /** Pointer id owning the in-flight touch session; a second finger must
     * not overwrite or re-classify an active gesture (multi-touch safety). */
    private swipePointerId: number | null = null;
    /** Start point of an in-flight touch pointer, for swipe classification. */
    private swipeStart: { readonly x: number; readonly y: number } | null = null;
    /** Position the current gesture-seek burst accumulates from. Re-read from
     * the media element only on burst start — mid-burst commits target
     * `base + totalSeconds` so rapid taps stack 10/20/30 s even before any
     * `timeupdate` event confirms the earlier seek landed. */
    private gestureSeekBase: number | null = null;

    state: VideoViewerState = {
        status: initialStatus(),
        variants: [],
        textTracks: [],
        imageTracks: [],
        autoVariantActive: true,
        controlsVisible: true,
        error: null,
        splash: null,
        splashKey: 0,
        disableCaptureCors: false,
        gestureSeekIndicator: null,
        bufferedEnd: 0
    };

    componentDidMount = (): void => {
        ensurePolyfills();
        const useNative = !isShakaSupported();
        this.setState((s) => ({
            status: { ...s.status, nativeFallback: useNative }
        }));
        if (useNative) {
            this.bindVideoEvents();
            return;
        }
        const videoEl = this.videoRef.current;
        if (!videoEl) return;
        const player = new shaka.Player();
        this.player = player;
        player.addEventListener(`trackschanged`, this.handleTracksChanged);
        player.addEventListener(`adaptation`, this.handleTracksChanged);
        player.addEventListener(`buffering`, this.handleBufferingEvent);
        player.addEventListener(`error`, this.handleShakaError);
        void this.attachAndLoad(player, videoEl, this.props.src);
        this.bindVideoEvents();
        document.addEventListener(`fullscreenchange`, this.handleFullscreenChange);
    };

    componentDidUpdate = (prev: VideoViewerProps): void => {
        if (prev.src !== this.props.src) this.reload(this.props.src);
        // Feature flip mid-flight: a pending single-tap toggle or seek
        // indicator must not fire once `gestures` has been switched off.
        if (prev.gestures && !this.props.gestures) {
            this.cancelSingleTapTimer();
            if (this.seekIndicatorTimer !== null) {
                clearTimeout(this.seekIndicatorTimer);
                this.seekIndicatorTimer = null;
            }
            this.gestureTrackerState = initialGestureTrackerState;
            this.gestureSeekBase = null;
            if (this.state.gestureSeekIndicator !== null) {
                this.setState({ gestureSeekIndicator: null });
            }
        }
    };

    private reload = (src: string): void => {
        const videoEl = this.videoRef.current;
        if (!videoEl) return;
        this.setState((s) => ({
            status: { ...s.status, currentTime: 0, buffering: true },
            variants: [],
            textTracks: [],
            imageTracks: [],
            error: null,
            bufferedEnd: 0,
            gestureSeekIndicator: null
        }));
        this.gestureTrackerState = initialGestureTrackerState;
        this.gestureSeekBase = null;
        const player = this.player;
        if (!player) {
            videoEl.src = src;
            videoEl.load();
            return;
        }
        void player.load(src).catch((err: unknown) => this.handleLoadError(err));
    };

    componentWillUnmount = (): void => {
        this.cancelled = true;
        if (this.hideTimer !== null) clearTimeout(this.hideTimer);
        if (this.singleTapTimer !== null) clearTimeout(this.singleTapTimer);
        if (this.seekIndicatorTimer !== null) clearTimeout(this.seekIndicatorTimer);
        document.removeEventListener(`fullscreenchange`, this.handleFullscreenChange);
        const videoEl = this.videoRef.current;
        if (videoEl) {
            videoEl.removeEventListener(`enterpictureinpicture`, this.handlePipEnter);
            videoEl.removeEventListener(`leavepictureinpicture`, this.handlePipLeave);
        }
        if (this.frameGrabber) {
            this.frameGrabber.destroy();
            this.frameGrabber = null;
            this.frameGrabberSrc = null;
        }
        // Release the Web Audio volume-boost graph. Browsers cap concurrent
        // AudioContexts per tab, so leaking one on every mount/unmount of a
        // boosted player eventually exhausts them and holds the audio
        // hardware — matching the documented contract on `audioContext`.
        if (this.audioContext) {
            void this.audioContext.close().catch(() => {
                // close() rejects if the context is already closed; nothing
                // left to release, so swallow it.
            });
        }
        this.audioContext = null;
        this.mediaElementSource = null;
        this.compressorNode = null;
        this.gainNode = null;
        const player = this.player;
        this.player = null;
        if (player) void player.destroy();
    };

    private attachAndLoad = async (
        player: ShakaPlayer,
        videoEl: HTMLVideoElement,
        src: string
    ): Promise<void> => {
        try {
            await player.attach(videoEl);
            if (this.cancelled) return;
            await player.load(src);
        } catch (err: unknown) {
            if (this.cancelled) return;
            this.handleLoadError(err);
        }
    };

    private bindVideoEvents = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        videoElement.addEventListener(`enterpictureinpicture`, this.handlePipEnter);
        videoElement.addEventListener(`leavepictureinpicture`, this.handlePipLeave);
    };

    private handleLoadError = (err: unknown): void => {
        const error: VideoError =
            err instanceof shaka.util.Error
                ? { kind: `shaka`, code: err.code, category: err.category }
                : err instanceof Error
                  ? { kind: `message`, message: err.message }
                  : { kind: `unknown` };
        this.setState({ error });
    };

    private handleShakaError = (e: Event): void => {
        const detail = (e as Event & { detail?: shaka.util.Error }).detail;
        if (detail) this.handleLoadError(detail);
    };

    /**
     * A `<video>` element in CORS mode (`crossOrigin="anonymous"`) fetches its
     * media as a CORS request. A cross-origin server that omits
     * `Access-Control-Allow-Origin` then fails the load entirely
     * (`MEDIA_ERR_SRC_NOT_SUPPORTED`) — the video never plays. Since URL
     * resolution is the consumer's responsibility, CORS-less cross-origin CDN
     * URLs are an expected input, so playback must win over frame capture:
     * retry the load once without `crossOrigin` and mark capture blocked for
     * the session. Only after that fallback also fails do we surface an error.
     */
    private handleVideoError = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        if (!this.state.disableCaptureCors) {
            this.captureBlocked = true;
            this.setState({ disableCaptureCors: true }, () => this.reload(this.props.src));
            return;
        }
        const mediaError = videoElement.error;
        if (mediaError) {
            this.setState({
                error: {
                    kind: `media`,
                    code: mediaError.code,
                    message: mediaError.message
                }
            });
        }
    };

    private handleBufferingEvent = (e: Event): void => {
        const buffering = (e as Event & { buffering?: boolean }).buffering ?? false;
        this.setState((s) => ({ status: { ...s.status, buffering } }));
    };

    private handleTracksChanged = (): void => {
        const player = this.player;
        if (!player) return;
        const variants = player.getVariantTracks().map(toVariantOption);
        const textTracks = player.getTextTracks().map(toTextTrackOption);
        const imageTracks = player.getImageTracks().map(toImageTrackOption);
        const abrEnabled = player.getConfiguration().abr?.enabled ?? true;
        const anyActive = textTracks.some((t) => t.active);
        this.setState((s) => ({
            variants,
            textTracks,
            imageTracks,
            autoVariantActive: abrEnabled,
            status: { ...s.status, textTracksVisible: anyActive }
        }));
    };

    private getThumbnailAt = async (time: number): Promise<ThumbnailFrame | null> => {
        const player = this.player;
        const tracks = this.state.imageTracks;
        // 1. Prefer Shaka's native image tracks when the manifest exposes them.
        if (player && tracks.length > 0) {
            // Prefer the largest image track (highest pixel area). For most
            // manifests there's only one, but DASH allows multiple — picking
            // the biggest gives the sharpest preview.
            const best = [...tracks].sort(
                (a, b) =>
                    (b.width ?? 0) * (b.height ?? 0) -
                    (a.width ?? 0) * (a.height ?? 0)
            )[0];
            try {
                const thumb = await player.getThumbnails(best.id, time);
                if (thumb && thumb.uris[0]) return toThumbnailFrame(thumb);
            } catch (error: unknown) {
                log.debug(`VideoViewer: shaka thumbnails unavailable, falling back to frame-grab`, error);
            }
        }
        // 2. Frame-grab fallback: only for progressive video/* sources where a
        // plain <video src> can decode it without MSE. DASH/HLS manifests that
        // don't expose image tracks return null — we'd need a second Shaka
        // instance to scrub, which is out of scope.
        if (isVideoMimeType(this.props.mimeType)) {
            const grabber = this.ensureFrameGrabber();
            if (grabber) return grabber.getThumbnail(time);
        }
        return null;
    };

    private ensureFrameGrabber = (): VideoFrameGrabber | null => {
        if (typeof document === `undefined`) return null;
        if (this.frameGrabber && this.frameGrabberSrc === this.props.src) {
            return this.frameGrabber;
        }
        if (this.frameGrabber) {
            this.frameGrabber.destroy();
            this.frameGrabber = null;
        }
        this.frameGrabber = new VideoFrameGrabber(this.props.src);
        this.frameGrabberSrc = this.props.src;
        return this.frameGrabber;
    };

    private handleTimeUpdate = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        this.setState((s) => ({
            status: { ...s.status, currentTime: videoElement.currentTime }
        }));
    };

    private handleLoadedMetadata = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        this.setState((s) => ({
            status: { ...s.status, duration: videoElement.duration, buffering: false }
        }));
    };

    private handlePlay = (): void =>
        this.setState((s) => ({ status: { ...s.status, playing: true } }));
    private handlePause = (): void =>
        this.setState((s) => ({ status: { ...s.status, playing: false } }));
    private handleVolumeChange = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        this.setState((s) => {
            // When the user has pushed volume above 1.0 the GainNode owns
            // the displayed level — videoElement.volume is pinned at 1.0 and reading
            // it back would erase the boost. Preserve s.status.volume.
            if (s.status.volume > 1) {
                return { status: { ...s.status, muted: videoElement.muted } };
            }
            return {
                status: {
                    ...s.status,
                    volume: videoElement.volume,
                    muted: videoElement.muted
                }
            };
        });
    };
    private handleRateChange = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        this.setState((s) => ({
            status: { ...s.status, playbackRate: videoElement.playbackRate }
        }));
    };
    private handleEnded = (): void => {
        this.setState((s) => ({
            status: { ...s.status, playing: false, currentTime: s.status.duration }
        }));
        this.props.onEnded?.();
    };

    /** Buffered extent for the persistent progress bar. Read from the media
     * element's own TimeRanges — works identically on the shaka (MSE) and
     * native fallback paths. Fired alongside timeupdate via React's
     * onProgress + onTimeUpdate handlers. */
    private handleProgressEvent = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        const buffered = videoElement.buffered;
        const duration = videoElement.duration;
        if (!buffered || buffered.length === 0 || !Number.isFinite(duration) || duration <= 0) {
            return;
        }
        const end = buffered.end(buffered.length - 1);
        this.setState((s) => (Math.abs(s.bufferedEnd - end) < 0.01 ? null : { bufferedEnd: end }));
    };

    private handlePipEnter = (): void =>
        this.setState((s) => ({ status: { ...s.status, pictureInPicture: true } }));
    private handlePipLeave = (): void =>
        this.setState((s) => ({ status: { ...s.status, pictureInPicture: false } }));
    private handleFullscreenChange = (): void => {
        const fullscreen = document.fullscreenElement === this.wrapperRef.current;
        this.setState((s) => ({ status: { ...s.status, fullscreen } }));
    };

    private togglePlay = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        if (videoElement.paused) {
            void videoElement.play().catch((err: unknown) => this.handleLoadError(err));
        } else {
            videoElement.pause();
        }
    };

    /** Trigger the YouTube-style centred play/pause splash icon. Reads
     * the current paused state to decide which icon to show — call AFTER
     * the new state has been written. */
    private flashSplash = (kind: `play` | `pause`): void => {
        this.setState((s) => ({ splash: kind, splashKey: s.splashKey + 1 }));
    };
    private clearSplash = (): void => {
        if (this.state.splash !== null) this.setState({ splash: null });
    };
    /**
     * Seek the player to the given absolute time, in seconds. Exposed as a
     * public method so consumers can jump to a chapter / cue via a ref
     * (`<VideoViewer ref={r} chapters={…} />` then `r.current?.seekTo(t)`).
     */
    seekTo = (seconds: number): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        const max = Number.isFinite(videoElement.duration) ? videoElement.duration : seconds;
        videoElement.currentTime = Math.max(0, Math.min(max, seconds));
    };

    /**
     * Snapshot the main `<video>` element's currently-decoded frame into a
     * 160×90 JPEG blob. Used by the seek-bar preview during drag so the
     * floating tile shows *exactly* the frame the user sees in the player
     * (the hidden grabber video lags slightly because it seeks on its own
     * schedule). Returns null when no frame is decoded yet or when the
     * canvas would be tainted by a CORS-less video source.
     */
    captureCurrentFrame = async (): Promise<ThumbnailFrame | null> => {
        if (this.captureBlocked) return null;
        const videoElement = this.videoRef.current;
        if (!videoElement || videoElement.videoWidth === 0 || videoElement.videoHeight === 0) return null;
        if (typeof document === `undefined`) return null;
        if (!this.liveCaptureCanvas || !this.liveCaptureCtx) {
            this.liveCaptureCanvas = document.createElement(`canvas`);
            this.liveCaptureCanvas.width = 160;
            this.liveCaptureCanvas.height = 90;
            this.liveCaptureCtx = this.liveCaptureCanvas.getContext(`2d`);
        }
        const canvas = this.liveCaptureCanvas;
        const canvasContext = this.liveCaptureCtx;
        if (!canvasContext) return null;
        const scale = Math.min(160 / videoElement.videoWidth, 90 / videoElement.videoHeight);
        const destinationWidth = videoElement.videoWidth * scale;
        const destinationHeight = videoElement.videoHeight * scale;
        canvasContext.fillStyle = `#000`;
        canvasContext.fillRect(0, 0, 160, 90);
        try {
            canvasContext.drawImage(
                videoElement,
                0,
                0,
                videoElement.videoWidth,
                videoElement.videoHeight,
                (160 - destinationWidth) / 2,
                (90 - destinationHeight) / 2,
                destinationWidth,
                destinationHeight
            );
        } catch (error: unknown) {
            log.debug(`VideoViewer: drawImage failed (likely tainted canvas — cross-origin without CORS)`, error);
            this.captureBlocked = true;
            return null;
        }
        return new Promise<ThumbnailFrame | null>((resolve) => {
            try {
                canvas.toBlob(
                    (blob) => {
                        if (!blob) {
                            resolve(null);
                            return;
                        }
                        resolve({
                            uri: URL.createObjectURL(blob),
                            width: 160,
                            height: 90,
                            sprite: false,
                            positionX: 0,
                            positionY: 0,
                            imageWidth: 160,
                            imageHeight: 90,
                            startTime: videoElement.currentTime,
                            duration: 0
                        });
                    },
                    `image/jpeg`,
                    0.7
                );
            } catch (error: unknown) {
                log.debug(`VideoViewer: canvas.toBlob blocked (tainted canvas)`, error);
                this.captureBlocked = true;
                resolve(null);
            }
        });
    };
    private seekBy = (delta: number): void => this.seekTo(this.state.status.currentTime + delta);
    private ensureGainNode = (): GainNode | null => {
        if (this.gainNode) {
            // Browsers auto-suspend AudioContexts when the tab loses
            // focus, OS power-management kicks in, or other contexts on
            // the page compete for resources. Resume on every reuse so a
            // boost set hours ago still produces audio when the user
            // returns to the tab.
            this.resumeAudio();
            return this.gainNode;
        }
        const videoElement = this.videoRef.current;
        if (!videoElement || typeof window === `undefined`) return null;
        const AC = window.AudioContext ?? (window as Window & {
            webkitAudioContext?: typeof AudioContext;
        }).webkitAudioContext;
        if (!AC) return null;
        try {
            this.audioContext = new AC();
            this.mediaElementSource = this.audioContext.createMediaElementSource(videoElement);
            // Compressor sits between source and gain so high boosts don't
            // clip ugly. Defaults: threshold -24 dB, ratio 4:1, fast
            // attack, soft knee. Sources that don't peak near 0 dB stay
            // essentially unchanged, so 1.0× sounds like the native path.
            this.compressorNode = this.audioContext.createDynamicsCompressor();
            this.gainNode = this.audioContext.createGain();
            this.mediaElementSource.connect(this.compressorNode);
            this.compressorNode.connect(this.gainNode);
            this.gainNode.connect(this.audioContext.destination);
            // Fresh AudioContexts default to 'suspended' until a user
            // gesture resumes them. Without this call the source would
            // be rerouted through Web Audio but produce no sound at all.
            this.resumeAudio();
            return this.gainNode;
        } catch (error: unknown) {
            // createMediaElementSource throws if called twice for the same
            // element, and AudioContext construction can fail without a
            // user gesture. Fall back gracefully — the caller will clamp
            // the visible level at 1.0.
            log.debug(`VideoViewer: AudioContext setup failed`, error);
            return null;
        }
    };

    private resumeAudio = (): void => {
        const ac = this.audioContext;
        if (!ac) return;
        if (ac.state === `suspended`) {
            void ac.resume().catch(() => {
                // Resume can be rejected if no user gesture has happened
                // yet; the next click on the player surface will pick it
                // back up because togglePlay() triggers playback which
                // counts as a gesture.
            });
        }
    };

    private setVolume = (level: number): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        const clamped = clampVolume(level);
        if (clamped > 1) {
            const gain = this.ensureGainNode();
            if (gain) {
                videoElement.volume = 1;
                gain.gain.value = clamped;
            } else {
                videoElement.volume = 1;
            }
        } else {
            videoElement.volume = clamped;
            if (this.gainNode) this.gainNode.gain.value = 1;
        }
        if (clamped > 0 && videoElement.muted) videoElement.muted = false;
        // The volumechange event from setting videoElement.volume only sees values
        // up to 1.0; push the boosted level into state directly so the
        // displayed % reflects what the user asked for.
        this.setState((s) => ({ status: { ...s.status, volume: clamped } }));
    };
    private toggleMute = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        videoElement.muted = !videoElement.muted;
    };
    private setPlaybackRate = (rate: number): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement) return;
        videoElement.playbackRate = rate;
    };
    private togglePictureInPicture = (): void => {
        const videoElement = this.videoRef.current;
        if (!videoElement || !supportsPip()) return;
        if (this.state.status.pictureInPicture) {
            void document.exitPictureInPicture();
        } else {
            void videoElement.requestPictureInPicture().catch((err: unknown) => this.handleLoadError(err));
        }
    };
    private toggleFullscreen = (): void => {
        const wrapper = this.wrapperRef.current;
        if (!wrapper) return;
        if (document.fullscreenElement) {
            void document.exitFullscreen();
        } else {
            void wrapper.requestFullscreen().catch((err: unknown) => this.handleLoadError(err));
        }
    };
    private toggleCaptions = (): void => {
        const player = this.player;
        if (!player) return;
        const tracks = this.state.textTracks;
        if (tracks.length === 0) return;
        if (this.state.status.textTracksVisible) {
            player.selectTextTrack(null);
            this.setState((s) => ({
                status: { ...s.status, textTracksVisible: false }
            }));
            return;
        }
        const matchingTrack = player.getTextTracks().find((t) => t.id === tracks[0].id);
        if (matchingTrack) player.selectTextTrack(matchingTrack);
        this.setState((s) => ({
            status: { ...s.status, textTracksVisible: true }
        }));
    };
    private selectVariant = (variantId: number | null): void => {
        const player = this.player;
        if (!player) return;
        if (variantId === null) {
            player.configure({ abr: { enabled: true } });
            this.setState({ autoVariantActive: true });
            return;
        }
        const track = player.getVariantTracks().find((t) => t.id === variantId);
        if (!track) return;
        player.configure({ abr: { enabled: false } });
        player.selectVariantTrack(track, true);
        this.setState({ autoVariantActive: false });
    };
    private selectTextTrack = (textTrackId: number | null): void => {
        const player = this.player;
        if (!player) return;
        if (textTrackId === null) {
            player.selectTextTrack(null);
            this.setState((s) => ({
                status: { ...s.status, textTracksVisible: false }
            }));
            return;
        }
        const track = player.getTextTracks().find((t) => t.id === textTrackId);
        if (!track) return;
        player.selectTextTrack(track);
        this.setState((s) => ({
            status: { ...s.status, textTracksVisible: true }
        }));
    };

    /** True while a control-bar widget (button, slider, menu) currently holds
     * keyboard focus. We must not auto-hide the toolbar in that case, or the
     * focus ring would sit on an invisible off-screen control (WCAG 2.4.7). */
    private isFocusWithinControls = (): boolean => {
        const wrapper = this.wrapperRef.current;
        const active = typeof document !== `undefined` ? document.activeElement : null;
        if (!wrapper || !active || active === wrapper) return false;
        return wrapper.contains(active);
    };
    private scheduleControlsHide = (): void => {
        if (this.hideTimer !== null) clearTimeout(this.hideTimer);
        if (!this.state.status.playing) return;
        if (this.isFocusWithinControls()) return;
        this.hideTimer = setTimeout(() => {
            if (this.cancelled) return;
            this.setState({ controlsVisible: false });
        }, CONTROL_AUTOHIDE_MS);
    };
    private showControls = (): void => {
        if (!this.state.controlsVisible) this.setState({ controlsVisible: true });
        this.scheduleControlsHide();
    };
    /** True when the touch gesture/swipe layer owns the player surface. */
    private isTouchLayerActive = (): boolean =>
        Boolean(this.props.gestures || this.props.swipeFullscreen);
    private handlePointerMove = (e: PointerEvent<HTMLDivElement>): void => {
        // With the touch layer active, touch "hover" must not reveal the
        // controls — the tap layer exclusively drives visibility (B6: a
        // double-tap seek neither shows nor re-arms the auto-hide timer,
        // and a single-tap reveal must not race a pointermove reveal).
        if (this.isTouchLayerActive() && e.pointerType === `touch`) return;
        this.showControls();
    };
    private handlePointerLeave = (e: PointerEvent<HTMLDivElement>): void => {
        // Touch pointers emit an implicit leave right after pointerup; with
        // the touch layer active that must not hide what the tap layer just
        // decided (mouse leaving still hides as before).
        if (this.isTouchLayerActive() && e.pointerType === `touch`) return;
        if (this.state.status.playing && !this.isFocusWithinControls()) {
            this.setState({ controlsVisible: false });
        }
    };
    // Reveal the controls whenever focus lands anywhere inside the player
    // (onFocus bubbles from the control-bar children), and re-arm the
    // auto-hide once focus leaves them.
    private handleFocus = (): void => {
        // Tapping a tabindex=0 surface focuses it. With the touch layer
        // active that synthetic focus must not race the delayed single-tap
        // toggle — otherwise tap-to-reveal flashes the controls and then
        // hides them again 250 ms later. Keyboard/mouse focus is unaffected.
        if (this.isTouchLayerActive() && Date.now() - this.lastGestureActionAt < GESTURE_CLICK_GUARD_MS) {
            return;
        }
        this.showControls();
    };
    private handleBlur = (): void => this.scheduleControlsHide();

    // ------------------------------------------------------------------
    // Touch gesture layer (`gestures` / `swipeFullscreen`). Both layers
    // share one pointer pipeline: pointerdown captures the start point,
    // pointerup classifies the interaction (swipe first, then tap). Mouse
    // pointers are ignored entirely so desktop behaviour never changes.
    // ------------------------------------------------------------------

    /** True when the wrapper (or an ancestor/document element) renders
     * right-to-left. Attribute checks are authoritative and jsdom-safe; the
     * computed-style probe covers inherited `dir` values in real browsers. */
    private isRtlSurface = (): boolean => {
        const wrapper = this.wrapperRef.current;
        if (!wrapper) return false;
        if (wrapper.getAttribute(`dir`) === `rtl`) return true;
        if (
            typeof document !== `undefined` &&
            document.documentElement.getAttribute(`dir`) === `rtl`
        ) {
            return true;
        }
        return typeof window !== `undefined`
            && typeof window.getComputedStyle === `function`
            && window.getComputedStyle(wrapper).direction === `rtl`;
    };

    /** Deliberate control-visibility toggle from a single tap. Hiding also
     * cancels any pending auto-hide timer so it can't re-hide/fight; showing
     * goes through showControls() which re-arms the auto-hide clock — the
     * same contract as every other deliberate reveal. */
    private toggleControlsVisibility = (): void => {
        if (this.state.controlsVisible) {
            if (this.hideTimer !== null) {
                clearTimeout(this.hideTimer);
                this.hideTimer = null;
            }
            this.setState({ controlsVisible: false });
            return;
        }
        this.showControls();
    };

    private cancelSingleTapTimer = (): void => {
        if (this.singleTapTimer === null) return;
        clearTimeout(this.singleTapTimer);
        this.singleTapTimer = null;
    };

    private scheduleSingleTapToggle = (): void => {
        this.cancelSingleTapTimer();
        this.singleTapTimer = setTimeout(() => {
            this.singleTapTimer = null;
            if (this.cancelled) return;
            this.toggleControlsVisibility();
        }, GESTURE_SINGLE_TAP_DELAY_MS);
    };

    /** Show the ephemeral "+N s / −N s" indicator on the tapped side. The
     * fade is driven by the burst reset window: every accumulating tap
     * re-keys the overlay (restarting its CSS animation) and rearms the
     * clear timer. */
    private showSeekIndicator = (side: SeekSide, totalSeconds: number): void => {
        this.setState((s) => ({
            gestureSeekIndicator: {
                side,
                totalSeconds,
                key: s.gestureSeekIndicator ? s.gestureSeekIndicator.key + 1 : 0
            }
        }));
        if (this.seekIndicatorTimer !== null) clearTimeout(this.seekIndicatorTimer);
        this.seekIndicatorTimer = setTimeout(() => {
            this.seekIndicatorTimer = null;
            if (this.cancelled) return;
            this.gestureSeekBase = null;
            this.setState({ gestureSeekIndicator: null });
        }, GESTURE_BURST_RESET_MS);
    };

    private enterFullscreenLandscape = (): void => {
        const wrapper = this.wrapperRef.current;
        if (!wrapper || document.fullscreenElement) return;
        void wrapper
            .requestFullscreen()
            .then(() => lockLandscapeIfSupported())
            .catch((err: unknown) => this.handleLoadError(err));
    };

    /** Exit fullscreen ONLY when it is OUR wrapper that's fullscreen — a
     * swipe-down must never tear down some other element's fullscreen
     * session ("stays in player"). */
    private exitPlayerFullscreen = (): void => {
        if (document.fullscreenElement !== this.wrapperRef.current) return;
        unlockOrientationIfSupported();
        void document.exitFullscreen().catch((err: unknown) => this.handleLoadError(err));
    };

    private handleTouchPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
        // A second finger never starts (or resets) a gesture session — the
        // first pointer owns classification until it goes up or cancels.
        if (this.swipePointerId !== null) return;
        // Fresh pointer session — clear any stale suppression left over from
        // an earlier consumed tap whose synthetic click never fired.
        this.suppressNextSurfaceClick = false;
        if (e.pointerType !== `touch`) return;
        this.swipePointerId = e.pointerId;
        this.swipeStart = { x: e.clientX, y: e.clientY };
    };

    private handleTouchPointerUp = (e: PointerEvent<HTMLDivElement>): void => {
        if (e.pointerType !== `touch`) return;
        const ownedSession = e.pointerId === this.swipePointerId;
        const start = this.swipeStart;
        this.swipeStart = null;
        this.swipePointerId = null;
        const wrapper = this.wrapperRef.current;
        if (!wrapper || !ownedSession || start === null) return;
        // Taps and swipes on the bare player surface only — events bubbling
        // out of control-bar widgets belong to those widgets.
        if (e.target !== e.currentTarget && e.target !== this.videoRef.current) return;

        // 1. Swipe layer: vertical drags past the threshold toggle fullscreen.
        if (this.props.swipeFullscreen) {
            const swipe = resolveVerticalSwipe(start.x, start.y, e.clientX, e.clientY);
            if (swipe === `up`) {
                this.consumeTouchAction();
                this.enterFullscreenLandscape();
                return;
            }
            if (swipe === `down`) {
                this.consumeTouchAction();
                this.exitPlayerFullscreen();
                return;
            }
        }

        // 2. Tap layer: single/double-tap classification with accumulation.
        if (!this.props.gestures) return;
        const rect = wrapper.getBoundingClientRect();
        const offsetFraction =
            rect.width > 0 ? Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1) : 0.5;
        const result = resolveGestureAction(this.gestureTrackerState, {
            timeStamp: Date.now(),
            offsetFraction,
            rtl: this.isRtlSurface()
        });
        this.gestureTrackerState = result.state;
        const action = result.action;
        if (!action) {
            this.consumeTouchAction();
            return;
        }
        // The gesture layer owns touch taps — the follow-up click must not
        // ALSO run the desktop surface-click play/pause path.
        this.consumeTouchAction();
        switch (action.kind) {
            case `singleTap`:
                this.scheduleSingleTapToggle();
                return;
            case `seekTap`:
                this.cancelSingleTapTimer();
                // Commit each step immediately (responsive). Mid-burst steps
                // accumulate from the burst's base position — see
                // gestureSeekBase — so 10/20/30 lands even when no timeupdate
                // event has confirmed the earlier seek yet.
                {
                    const videoElement = this.videoRef.current;
                    if (
                        videoElement &&
                        (this.gestureSeekBase === null
                            || Math.abs(action.totalSeconds) === GESTURE_SEEK_STEP_SECONDS)
                    ) {
                        this.gestureSeekBase = videoElement.currentTime;
                    }
                    if (this.gestureSeekBase !== null) {
                        this.seekTo(this.gestureSeekBase + action.totalSeconds);
                    }
                }
                this.showSeekIndicator(action.side, action.totalSeconds);
                return;
        }
    };

    /** Record a touch interaction the gesture/swipe layer consumed: the
     * synthetic click is suppressed AND the desktop focus/dblclick handlers
     * ignore their browser-synthesised counterparts for a short window. */
    private consumeTouchAction = (): void => {
        this.suppressNextSurfaceClick = true;
        this.lastGestureActionAt = Date.now();
    };

    private handleTouchPointerCancel = (): void => {
        this.swipeStart = null;
        this.swipePointerId = null;
    };

    private handleSurfaceClick = (e: MouseEvent<HTMLDivElement>): void => {
        // A consumed touch tap/swipe already ran its own action; swallow the
        // synthetic click so it doesn't double-toggle playback.
        if (this.suppressNextSurfaceClick) {
            this.suppressNextSurfaceClick = false;
            return;
        }
        if (e.target !== e.currentTarget && e.target !== this.videoRef.current) return;
        // Pick the icon BEFORE toggling: a click while playing transitions
        // into pause, so the splash should show the pause icon.
        const videoElement = this.videoRef.current;
        const wasPlaying = videoElement ? !videoElement.paused : this.state.status.playing;
        this.togglePlay();
        this.flashSplash(wasPlaying ? `pause` : `play`);
    };
    private handleSurfaceDoubleClick = (e: MouseEvent<HTMLDivElement>): void => {
        if (e.target !== e.currentTarget && e.target !== this.videoRef.current) return;
        // A consumed touch double-tap seek must not ALSO toggle fullscreen
        // via the browser-synthesised dblclick that can follow the second
        // click (the suppression flag is already spent on click #2).
        if (
            this.isTouchLayerActive()
            && Date.now() - this.lastGestureActionAt < GESTURE_CLICK_GUARD_MS
        ) {
            return;
        }
        this.toggleFullscreen();
    };
    private handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
        // Only handle shortcuts when the wrapper or the bare video surface owns
        // the event. Keydowns bubbling up from focused control-bar widgets
        // (Mute/Fullscreen buttons, seek/volume Slider thumbs, portaled
        // quality/captions menus) must reach their native handlers untouched —
        // otherwise Space double-fires play, arrows double-seek the slider, and
        // typing in a menu toggles fullscreen. Mirrors handleSurfaceClick.
        if (e.target !== e.currentTarget && e.target !== this.videoRef.current) return;
        const action = resolveVideoKeyAction(e);
        if (!action) return;
        e.preventDefault();
        // Keyboard interaction re-reveals the auto-hidden control bar so a
        // keyboard-only user doesn't permanently lose it mid-playback.
        this.showControls();
        switch (action.kind) {
            case `togglePlay`:
                return this.togglePlay();
            case `seekBy`:
                return this.seekBy(action.seconds);
            case `setVolumeDelta`:
                return this.setVolume(clampVolume(this.state.status.volume + action.delta));
            case `toggleMute`:
                return this.toggleMute();
            case `toggleFullscreen`:
                return this.toggleFullscreen();
            case `togglePictureInPicture`:
                return this.togglePictureInPicture();
            case `toggleCaptions`:
                return this.toggleCaptions();
            case `setPlaybackRate`: {
                const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
                const i = rates.indexOf(this.state.status.playbackRate);
                const next = rates[Math.max(0, Math.min(rates.length - 1, i + action.rate))];
                return this.setPlaybackRate(next);
            }
        }
    };

    render = () => {
        const {
            src,
            mimeType,
            name,
            autoplay,
            muted,
            loop,
            poster,
            strings,
            className,
            style,
            gestures,
            persistentProgress,
            swipeFullscreen,
            autoplayNext,
            onAutoplayNextChange,
            actions
        } = this.props;
        // Strings precedence: explicit prop > MowsContext translation > built-in English.
        const contextStrings = this.context?.t?.videoViewer;
        const t = { ...DEFAULT_STRINGS, ...(contextStrings ?? {}), ...strings };
        // Pass the merged strings down to the ControlBar / SeekPreview so
        // they see the same locale.
        const childStrings: Partial<VideoViewerStrings> = { ...(contextStrings ?? {}), ...strings };
        const useNative = this.state.status.nativeFallback;
        const errorText = this.state.error ? formatVideoError(this.state.error, t) : null;
        // The gesture/swipe layers share the wrapper's pointer pipeline; only
        // wire it when at least one of them is enabled.
        const touchLayerEnabled = Boolean(gestures || swipeFullscreen);
        const status = this.state.status;
        const progressDuration = status.duration > 0 ? status.duration : 0;
        return (
            <div
                ref={this.wrapperRef}
                tabIndex={0}
                role={`region`}
                aria-label={name ?? `video`}
                style={style}
                onPointerMove={this.handlePointerMove}
                onPointerLeave={this.handlePointerLeave}
                onPointerDown={touchLayerEnabled ? this.handleTouchPointerDown : undefined}
                onPointerUp={touchLayerEnabled ? this.handleTouchPointerUp : undefined}
                onPointerCancel={touchLayerEnabled ? this.handleTouchPointerCancel : undefined}
                onClick={this.handleSurfaceClick}
                onDoubleClick={this.handleSurfaceDoubleClick}
                onKeyDown={this.handleKeyDown}
                onFocus={this.handleFocus}
                onBlur={this.handleBlur}
                className={cn(
                    `VideoViewer relative flex h-full w-full items-center justify-center overflow-hidden bg-black select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`,
                    // Without owning the touch gestures the browser claims
                    // vertical swipes for page scroll (firing pointercancel
                    // before our pointerup) and double-taps for zoom — the
                    // swipe/gesture layers could never fire on real devices.
                    // Only applied when the features are on, so legacy
                    // surfaces keep scrolling/zooming exactly as before.
                    swipeFullscreen ? `touch-none` : gestures ? `touch-manipulation` : null,
                    className
                )}
            >
                <video
                    ref={this.videoRef}
                    className={`h-full w-full object-contain`}
                    src={useNative ? src : undefined}
                    controls={useNative}
                    autoPlay={autoplay}
                    muted={muted}
                    loop={loop}
                    poster={poster}
                    playsInline
                    // Request the media in CORS mode so `captureCurrentFrame`
                    // (canvas.drawImage(video) + toBlob) doesn't taint the
                    // canvas. A cross-origin server that omits CORS headers
                    // would otherwise fail the load outright, so `onError`
                    // (handleVideoError) retries once without `crossOrigin`
                    // for playback and gives up frame capture for the session.
                    crossOrigin={this.state.disableCaptureCors ? undefined : `anonymous`}
                    aria-label={name ? `${name} (${mimeType})` : mimeType}
                    onTimeUpdate={this.handleTimeUpdate}
                    onProgress={this.handleProgressEvent}
                    onLoadedMetadata={this.handleLoadedMetadata}
                    onPlay={this.handlePlay}
                    onPause={this.handlePause}
                    onVolumeChange={this.handleVolumeChange}
                    onRateChange={this.handleRateChange}
                    onEnded={this.handleEnded}
                    onError={this.handleVideoError}
                />

                {this.state.status.buffering && !this.state.error && (
                    <div
                        className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40`}
                    >
                        <Loader2
                            className={`h-10 w-10 animate-spin text-white/85`}
                            aria-label={t.loading}
                        />
                    </div>
                )}

                {this.state.splash && (
                    <div
                        key={this.state.splashKey}
                        className={`pointer-events-none absolute inset-0 flex items-center justify-center`}
                    >
                        <div
                            // YouTube-style splash: starts small + opaque,
                            // grows to ~1.3× while fading out over 600 ms.
                            // The `onAnimationEnd` on this element clears
                            // the splash state so the same key can be
                            // re-flashed on the next click.
                            onAnimationEnd={this.clearSplash}
                            className={`flex h-20 w-20 items-center justify-center rounded-full bg-black/60 text-white`}
                            style={{
                                animation: `mows-video-splash 600ms ease-out forwards`
                            }}
                        >
                            {this.state.splash === `play` ? (
                                <Play className={`h-9 w-9 fill-white`} />
                            ) : (
                                <Pause className={`h-9 w-9 fill-white`} />
                            )}
                        </div>
                        <style>
                            {`@keyframes mows-video-splash { from { transform: scale(0.7); opacity: 0.95; } to { transform: scale(1.4); opacity: 0; } }`}
                        </style>
                    </div>
                )}

                {this.state.error && (
                    <div
                        role={`alert`}
                        className={`absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-4 text-center text-white`}
                    >
                        <AlertTriangle className={`h-8 w-8 text-red-400`} />
                        <p className={`text-sm font-medium`}>{t.errorTitle}</p>
                        <p className={`max-w-md text-xs text-white/70`}>{errorText}</p>
                        <Button
                            size={`sm`}
                            variant={`outline`}
                            onClick={() => this.reload(this.props.src)}
                            className={`bg-white/10 text-white hover:bg-white/20`}
                        >
                            {t.errorRetry}
                        </Button>
                    </div>
                )}

                {gestures && this.state.gestureSeekIndicator && (
                    <div
                        key={this.state.gestureSeekIndicator.key}
                        aria-hidden
                        className={`pointer-events-none absolute inset-y-0 flex w-1/3 items-center justify-center ${
                            this.state.gestureSeekIndicator.side === `start` ? `start-0` : `end-0`
                        }`}
                        style={{
                            // Cosmetic fade only — the authoritative clear is
                            // the reset-window timer in showSeekIndicator.
                            animation: `mows-video-seek-indicator ${GESTURE_BURST_RESET_MS}ms ease-out forwards`
                        }}
                    >
                        <div
                            className={`flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-sm font-semibold tabular-nums text-white`}
                        >
                            {interpolate(
                                this.state.gestureSeekIndicator.side === `start`
                                    ? t.skipBackSeconds
                                    : t.skipAheadSeconds,
                                { seconds: Math.abs(this.state.gestureSeekIndicator.totalSeconds) }
                            )}
                        </div>
                        <style>
                            {
                                `@keyframes mows-video-seek-indicator { 0% { opacity: 0; transform: scale(0.8); } 15% { opacity: 1; transform: scale(1); } 70% { opacity: 1; } 100% { opacity: 0; } }`
                            }
                        </style>
                    </div>
                )}

                {!useNative && persistentProgress && (
                    <PersistentProgressBar
                        visible={
                            !this.state.controlsVisible
                            && status.playing
                            && !this.state.error
                        }
                        positionPercent={
                            progressDuration > 0 ? (status.currentTime / progressDuration) * 100 : 0
                        }
                        bufferedPercent={
                            progressDuration > 0
                                ? (this.state.bufferedEnd / progressDuration) * 100
                                : 0
                        }
                        onRevealControls={this.showControls}
                        label={t.showControls}
                    />
                )}

                {!useNative && (
                    <ControlBar
                        status={this.state.status}
                        variants={this.state.variants}
                        textTracks={this.state.textTracks}
                        chapters={this.props.chapters}
                        hasThumbnails={
                            this.state.imageTracks.length > 0 ||
                            isVideoMimeType(this.props.mimeType)
                        }
                        getThumbnail={this.getThumbnailAt}
                        captureCurrentFrame={this.captureCurrentFrame}
                        autoVariantActive={this.state.autoVariantActive}
                        visible={this.state.controlsVisible || !this.state.status.playing}
                        strings={childStrings}
                        actions={actions}
                        autoplayNext={autoplayNext}
                        onAutoplayNextChange={onAutoplayNextChange}
                        onTogglePlay={this.togglePlay}
                        onSeek={this.seekTo}
                        onVolume={this.setVolume}
                        onToggleMute={this.toggleMute}
                        onSelectVariant={this.selectVariant}
                        onSelectTextTrack={this.selectTextTrack}
                        onSetPlaybackRate={this.setPlaybackRate}
                        onTogglePictureInPicture={this.togglePictureInPicture}
                        onToggleFullscreen={this.toggleFullscreen}
                    />
                )}
            </div>
        );
    };
}
