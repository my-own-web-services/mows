import {
    AlertCircle,
    Download,
    Loader2,
    Pause,
    Play,
    Rewind,
    Volume1,
    Volume2,
    VolumeX,
    FastForward
} from "lucide-react";
import {
    forwardRef,
    useCallback,
    useContext,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type KeyboardEvent,
    type ReactNode
} from "react";
import { cn } from "@/lib/utils";
import { MowsContext } from "../../../lib/mowsContext/MowsContext";
import { Button } from "../../ui/button";
import { Slider } from "../../ui/slider";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger
} from "../../ui/tooltip";
import PlaybackRateControl from "../playbackRateControl/PlaybackRateControl";
import Waveform from "./Waveform";
import {
    DEFAULT_AUDIO_PLAYER_STRINGS,
    formatAudioTimestamp,
    type AudioPlayerStrings,
    type AudioPlayerVariant
} from "./types";

const SEEK_STEP_SECONDS = 5;
const VOLUME_STEP = 0.1;
const VOLUME_SLIDER_MAX = 1;

// Negatives → 0. Above duration → clamp to duration once it is known.
// When duration is unknown (NaN/0 before `loadedmetadata`) the value passes
// through; the browser will clamp it itself once metadata arrives, and we
// don't want to artificially pin the request to 0 in the meantime.
const clampSeekSeconds = (
    audioElement: HTMLAudioElement,
    seconds: number
): number => {
    const duration = audioElement.duration;
    const upper =
        Number.isFinite(duration) && duration > 0 ? duration : Infinity;
    return Math.max(0, Math.min(seconds, upper));
};

/**
 * Imperative handle exposed via `forwardRef`. Wire a ref to an
 * `<AudioPlayer>` to drive playback from outside the component — for
 * instance, to seek the audio when a synced lyric line is clicked.
 *
 * Before the underlying `<audio>` element mounts, mutating methods
 * (`seekTo`, `play`, `pause`) are no-ops, and accessor methods return
 * safe defaults (`getCurrentTime` / `getDuration` → `0`, `getElement`
 * → `null`), so callers can fire them without guarding.
 */
export interface AudioPlayerHandle {
    /**
     * Move playback to `seconds`. Negatives clamp to `0`; values above
     * `duration` clamp to `duration` once metadata is loaded. Non-finite
     * inputs (`NaN`, `Infinity`) are ignored.
     */
    readonly seekTo: (seconds: number) => void;
    /**
     * Start playback. Returns the underlying `HTMLAudioElement.play()`
     * promise so callers can observe browser autoplay rejection via
     * `.catch()`. Resolves immediately when the element hasn't mounted yet.
     */
    readonly play: () => Promise<void>;
    /** Pause playback. */
    readonly pause: () => void;
    /** Current playback position in seconds. */
    readonly getCurrentTime: () => number;
    /** Total media duration in seconds. `0` before metadata loads. */
    readonly getDuration: () => number;
    /**
     * Escape hatch returning the underlying `<audio>` element. Prefer
     * the typed methods above; reach for this only when you need APIs
     * the typed surface doesn't cover (Web Audio pipelines,
     * media-source extensions, etc.).
     */
    readonly getElement: () => HTMLAudioElement | null;
}

export interface AudioPlayerProps {
    /** Resolved audio URL. Consumers are responsible for any token / signed
     * URL resolution before passing this in. */
    readonly src: string;
    /** Optional display title shown in the `card` variant. */
    readonly title?: string;
    /** Optional secondary line (artist, podcast name, etc.) shown in the
     * `card` variant under the title. */
    readonly subtitle?: string;
    /** Optional artwork URL shown on the left of the `card` variant. */
    readonly artwork?: string;
    /** Pre-computed waveform peaks in [0, 1]. When omitted, a deterministic
     * procedural waveform is generated from `src`. */
    readonly peaks?: ReadonlyArray<number>;
    /** Visual variant. `bar` is a compact single-row player suitable for
     * lists and table cells; `card` is the full hero layout with artwork +
     * metadata stacked over a tall waveform. */
    readonly variant?: AudioPlayerVariant;
    readonly className?: string;
    readonly style?: CSSProperties;
    /** When true, autoplays on mount. Browsers require muted autoplay; if
     * the source isn't muted the playback request may be rejected and the
     * UI stays paused. */
    readonly autoPlay?: boolean;
    readonly loop?: boolean;
    /** `crossOrigin` to set on the underlying `<audio>` tag; needed when
     * the source must support range requests from a different origin. */
    readonly crossOrigin?: `anonymous` | `use-credentials`;
    readonly preload?: `none` | `metadata` | `auto`;
    /** When false, the download button is hidden in the trailing action
     * group. Defaults to true. */
    readonly downloadable?: boolean;
    /**
     * Bedienelemente, die NICHT gezeigt werden sollen.
     *
     * Ein Player steht in sehr verschiedenen Umgebungen. In einer
     * Sprachnachricht will niemand die Aufnahme herunterladen oder ihre
     * Geschwindigkeit ändern — dort sind diese Knöpfe nur Platz, der der
     * Zeitleiste fehlt. In einer Mediathek sind sie das Wichtigste.
     *
     * Die Entscheidung gehört deshalb dem Aufrufer und nicht einem
     * Bildschirm-Breakpoint: Wie breit der Player wirklich ist, weiß nur er.
     */
    readonly hiddenControls?: ReadonlyArray<`volume` | `rate` | `download` | `time`>;
    /** Optional filename suggestion for the download anchor. */
    readonly downloadName?: string;
    /** Translation overrides. Defaults to English. */
    readonly strings?: Partial<AudioPlayerStrings>;
    /** Optional slot rendered to the right of the timestamp in the `bar`
     * variant (or under the subtitle in the `card` variant). Useful for
     * badges, source chips, etc. */
    readonly trailing?: ReactNode;
    readonly onPlay?: () => void;
    readonly onPause?: () => void;
    readonly onEnded?: () => void;
    readonly onTimeUpdate?: (currentTime: number, duration: number) => void;
    readonly onError?: (error: MediaError | null) => void;
}

interface PlayerStatus {
    readonly playing: boolean;
    readonly buffering: boolean;
    readonly currentTime: number;
    readonly duration: number;
    readonly volume: number;
    readonly muted: boolean;
    readonly playbackRate: number;
    readonly error: MediaError | null;
}

const INITIAL_STATUS: PlayerStatus = {
    playing: false,
    buffering: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    muted: false,
    playbackRate: 1,
    error: null
};

export const AudioPlayer = forwardRef<AudioPlayerHandle, AudioPlayerProps>(
    (
        {
            src,
            title,
            subtitle,
            artwork,
            peaks,
            variant = `bar`,
            className,
            style,
            autoPlay = false,
            loop = false,
            crossOrigin,
            preload = `metadata`,
            downloadable = true,
            hiddenControls,
            downloadName,
            strings,
            trailing,
            onPlay,
            onPause,
            onEnded,
            onTimeUpdate,
            onError
        },
        ref
    ) => {
    // Pick up translated control labels (`t.audioPlayer.*`) when the player
    // is rendered inside a <MowsProvider>; fall back to the English defaults
    // otherwise. Explicit `props.strings` wins over both — same precedence as
    // VideoViewer (#77).
    const mows = useContext(MowsContext);
    const contextStrings = mows?.t?.audioPlayer;
    const t = useMemo(
        () => ({
            ...DEFAULT_AUDIO_PLAYER_STRINGS,
            ...(contextStrings ?? {}),
            ...strings
        }),
        [contextStrings, strings]
    );
    const audioRef = useRef<HTMLAudioElement | null>(null);
    // The event-listener effect keys on the live element identity so a
    // variant switch (which reconciles the shared <audio> at a different
    // child index and can remount it) re-binds all listeners to the new
    // node instead of leaving them orphaned on the dead one (#90). A stable
    // `key` on the <audio> below additionally lets React preserve the same
    // element across variants so playback itself doesn't reset.
    const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);
    const setAudioNode = useCallback((node: HTMLAudioElement | null): void => {
        audioRef.current = node;
        setAudioEl(node);
    }, []);
    const [status, setStatus] = useState<PlayerStatus>(INITIAL_STATUS);
    // While the user is mid-drag on the waveform, hold the seek value
    // locally and only commit to the audio element on release. Writing
    // through on every tick causes seek thrash on slow sources.
    const [scrubProgress, setScrubProgress] = useState<number | null>(null);

    // Stash the callback props in a ref so the event-listener effect can
    // depend on `[]` and stay attached for the component's lifetime.
    // Without this, an inline `onTimeUpdate={(t) => …}` on the parent
    // would tear down + reinstall all 11 listeners on every render and
    // race the user's volume drag during the re-sync block below.
    const callbacksRef = useRef({ onPlay, onPause, onEnded, onTimeUpdate, onError });
    /** Laeuft gerade die Dauer-Ermittlung? (siehe `dauerErmitteln`) */
    const dauerMessungRef = useRef(false);
    callbacksRef.current = { onPlay, onPause, onEnded, onTimeUpdate, onError };

    // Side-effect: wire audio element events to local status. We keep this
    // logic in one effect so the listeners share a single closure over
    // `setStatus` and there's no listener-leak hazard from staggered
    // attach/detach.
    useEffect(() => {
        const el = audioEl;
        if (!el) return;

        // Eine frisch aufgenommene Datei hat KEINE Dauer im Kopf.
        //
        // `MediaRecorder` schreibt WebM als Datenstrom: Zum Zeitpunkt des
        // Kopfes ist die Laenge noch unbekannt, und sie wird spaeter nicht
        // nachgetragen. Der Browser meldet deshalb `duration === Infinity`.
        // Der frueher hier stehende Ausdruck machte daraus schlicht `0` — und
        // genau so sah es aus: Eine gerade verschickte Sprachnachricht zeigte
        // als Gesamtlaenge dauerhaft „0:00", bis die Seite neu geladen wurde.
        //
        // Der uebliche Weg, die echte Laenge zu erfahren: einmal weit hinter
        // das Ende springen. Der Browser muss dann bis ans Ende lesen, kennt
        // die Dauer und meldet sie. Danach wird die Abspielposition wieder
        // zurueckgesetzt.
        const dauerErmitteln = () => {
            if (dauerMessungRef.current) return;
            dauerMessungRef.current = true;
            const zurueck = el.currentTime;
            const fertig = () => {
                el.removeEventListener(`timeupdate`, fertig);
                dauerMessungRef.current = false;
                // Zuruecksetzen, bevor der Zustand geschrieben wird — sonst
                // steht kurz die Sprungposition in der Anzeige.
                try {
                    el.currentTime = zurueck;
                } catch {
                    // Manche Quellen erlauben kein Springen; dann bleibt die
                    // Position, wo sie ist. Die Dauer stimmt trotzdem.
                }
                setStatus((s) => ({
                    ...s,
                    duration: Number.isFinite(el.duration) ? el.duration : 0,
                    currentTime: el.currentTime,
                    error: null
                }));
            };
            el.addEventListener(`timeupdate`, fertig);
            try {
                el.currentTime = 1e101;
            } catch {
                el.removeEventListener(`timeupdate`, fertig);
                dauerMessungRef.current = false;
            }
        };

        const onLoaded = () => {
            setStatus((s) => ({
                ...s,
                duration: Number.isFinite(el.duration) ? el.duration : 0,
                error: null
            }));
            // NUR bei `Infinity` nachmessen. `NaN` heisst „noch nichts
            // geladen" und klaert sich von selbst; `Infinity` heisst
            // „Datenstrom ohne Laengenangabe" und klaert sich nie.
            if (el.duration === Infinity) dauerErmitteln();
        };
        const onTime = () => {
            // Waehrend der Messung steht in `currentTime` die Sprungposition
            // (1e101 bzw. das Ende). Die gehoert nicht in die Anzeige.
            if (dauerMessungRef.current) return;
            setStatus((s) => ({ ...s, currentTime: el.currentTime }));
            callbacksRef.current.onTimeUpdate?.(el.currentTime, el.duration);
        };
        const onPlayEvt = () => {
            setStatus((s) => ({ ...s, playing: true, buffering: false }));
            callbacksRef.current.onPlay?.();
        };
        const onPauseEvt = () => {
            setStatus((s) => ({ ...s, playing: false }));
            callbacksRef.current.onPause?.();
        };
        const onWaiting = () => setStatus((s) => ({ ...s, buffering: true }));
        const onPlaying = () => setStatus((s) => ({ ...s, buffering: false }));
        const onVolume = () =>
            setStatus((s) => ({ ...s, volume: el.volume, muted: el.muted }));
        const onRate = () =>
            setStatus((s) => ({ ...s, playbackRate: el.playbackRate }));
        const onEndedEvt = () => {
            setStatus((s) => ({ ...s, playing: false }));
            callbacksRef.current.onEnded?.();
        };
        const onErr = () => {
            setStatus((s) => ({
                ...s,
                error: el.error,
                playing: false,
                buffering: false
            }));
            callbacksRef.current.onError?.(el.error);
        };

        el.addEventListener(`loadedmetadata`, onLoaded);
        el.addEventListener(`durationchange`, onLoaded);
        el.addEventListener(`timeupdate`, onTime);
        el.addEventListener(`play`, onPlayEvt);
        el.addEventListener(`pause`, onPauseEvt);
        el.addEventListener(`waiting`, onWaiting);
        el.addEventListener(`playing`, onPlaying);
        el.addEventListener(`volumechange`, onVolume);
        el.addEventListener(`ratechange`, onRate);
        el.addEventListener(`ended`, onEndedEvt);
        el.addEventListener(`error`, onErr);

        // Sync initial volume / rate to local state in case the element
        // started with non-defaults.
        setStatus((s) => ({
            ...s,
            volume: el.volume,
            muted: el.muted,
            playbackRate: el.playbackRate
        }));

        return () => {
            el.removeEventListener(`loadedmetadata`, onLoaded);
            el.removeEventListener(`durationchange`, onLoaded);
            el.removeEventListener(`timeupdate`, onTime);
            el.removeEventListener(`play`, onPlayEvt);
            el.removeEventListener(`pause`, onPauseEvt);
            el.removeEventListener(`waiting`, onWaiting);
            el.removeEventListener(`playing`, onPlaying);
            el.removeEventListener(`volumechange`, onVolume);
            el.removeEventListener(`ratechange`, onRate);
            el.removeEventListener(`ended`, onEndedEvt);
            el.removeEventListener(`error`, onErr);
        };
    }, [audioEl]);

    const togglePlay = useCallback((): void => {
        const el = audioRef.current;
        if (!el) return;
        if (el.paused) {
            void el.play().catch(() => {
                // Browsers reject autoplay without a user gesture; the
                // resulting rejection surfaces via the error listener or
                // is harmless when the user retries explicitly.
            });
        } else {
            el.pause();
        }
    }, []);

    const seekTo = useCallback((seconds: number): void => {
        const el = audioRef.current;
        if (!el || !Number.isFinite(seconds)) return;
        const target = clampSeekSeconds(el, seconds);
        el.currentTime = target;
        // Optimistic local mirror so the visible play-head doesn't lag a
        // frame behind. The subsequent `timeupdate` event will overwrite
        // with whatever value the element actually settled on (browsers
        // may snap to a keyframe).
        setStatus((s) => ({ ...s, currentTime: target }));
    }, []);

    const playMedia = useCallback((): Promise<void> => {
        const el = audioRef.current;
        if (!el) return Promise.resolve();
        return el.play();
    }, []);

    const pauseMedia = useCallback((): void => {
        audioRef.current?.pause();
    }, []);

    const getCurrentTime = useCallback(
        (): number => audioRef.current?.currentTime ?? 0,
        []
    );

    const getDuration = useCallback((): number => {
        const duration = audioRef.current?.duration;
        return Number.isFinite(duration) ? (duration as number) : 0;
    }, []);

    const getElement = useCallback(
        (): HTMLAudioElement | null => audioRef.current,
        []
    );

    // Imperative handle is built from the internal callbacks above so
    // the public ref path and the slider/keyboard paths share a single
    // implementation. Deps list the stable `useCallback` values
    // explicitly so any future capture changes are caught.
    useImperativeHandle(
        ref,
        () => ({
            seekTo,
            play: playMedia,
            pause: pauseMedia,
            getCurrentTime,
            getDuration,
            getElement
        }),
        [seekTo, playMedia, pauseMedia, getCurrentTime, getDuration, getElement]
    );

    const skipBy = useCallback(
        (delta: number): void => {
            const el = audioRef.current;
            if (!el) return;
            seekTo((el.currentTime || 0) + delta);
        },
        [seekTo]
    );

    const setVolume = useCallback((next: number): void => {
        const el = audioRef.current;
        if (!el) return;
        const clamped = Math.max(0, Math.min(1, next));
        el.volume = clamped;
        // Adjusting volume away from zero should auto-unmute. This mirrors
        // YouTube/Spotify behavior so the user doesn't have to also click
        // the unmute button after dragging the volume up.
        if (clamped > 0 && el.muted) el.muted = false;
    }, []);

    const toggleMute = useCallback((): void => {
        const el = audioRef.current;
        if (!el) return;
        el.muted = !el.muted;
    }, []);

    const setPlaybackRate = useCallback((rate: number): void => {
        const el = audioRef.current;
        if (!el) return;
        el.playbackRate = rate;
    }, []);

    // Visual-only scrub: update the waveform playhead without touching
    // audio.currentTime. Waveform fires this on every pointermove and on
    // pointerDown so the thumb tracks the pointer in real time.
    const handleWaveformScrubProgress = useCallback((ratio: number): void => {
        setScrubProgress(ratio);
    }, []);

    // Commit-on-release: only write to audio.currentTime once the user
    // lifts the pointer (or completes a keyboard step). This avoids the
    // seek-thrash on HTTP-range sources described in the design note above.
    const handleWaveformScrubCommit = useCallback(
        (ratio: number): void => {
            const el = audioRef.current;
            if (!el || !el.duration) return;
            seekTo(ratio * el.duration);
        },
        [seekTo]
    );

    // Reset time-sensitive status when the source URL changes. Volume, muted,
    // and playbackRate are device-level preferences and are preserved. The
    // previous track's currentTime, duration, and error belong only to the old
    // source — showing them for the new track is misleading, especially when
    // `preload="none"` means `loadedmetadata` never fires until the user hits
    // play.
    useEffect(() => {
        setStatus((s) => ({
            ...s,
            playing: false,
            buffering: false,
            currentTime: 0,
            duration: 0,
            error: null
        }));
        setScrubProgress(null);
    }, [src]);

    // Release the scrub-override the moment the audio element catches up.
    // Without this the slider could be pinned to the drag-end ratio after
    // play resumed, making the head appear stuck for a frame.
    useEffect(() => {
        if (scrubProgress === null) return;
        const id = window.setTimeout(() => setScrubProgress(null), 250);
        return () => window.clearTimeout(id);
    }, [scrubProgress, status.currentTime]);

    const progress = useMemo(() => {
        if (scrubProgress !== null) return scrubProgress;
        if (!status.duration) return 0;
        return Math.max(0, Math.min(1, status.currentTime / status.duration));
    }, [scrubProgress, status.currentTime, status.duration]);

    const displayedTime = scrubProgress !== null && status.duration > 0
        ? scrubProgress * status.duration
        : status.currentTime;

    const playLabel = status.playing ? t.pause : t.play;
    const muteLabel = status.muted || status.volume === 0 ? t.unmute : t.mute;
    const VolumeIcon = status.muted || status.volume === 0
        ? VolumeX
        : status.volume < 0.5
          ? Volume1
          : Volume2;

    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
        // Keep the affordances scoped to the root — don't hijack typing in
        // upstream inputs that might land inside the player.
        if (e.target !== e.currentTarget) return;
        switch (e.key) {
            case ` `:
            case `k`:
            case `K`:
                e.preventDefault();
                togglePlay();
                break;
            case `ArrowLeft`:
                e.preventDefault();
                skipBy(-SEEK_STEP_SECONDS);
                break;
            case `ArrowRight`:
                e.preventDefault();
                skipBy(SEEK_STEP_SECONDS);
                break;
            case `ArrowUp`:
                e.preventDefault();
                setVolume(status.volume + VOLUME_STEP);
                break;
            case `ArrowDown`:
                e.preventDefault();
                setVolume(status.volume - VOLUME_STEP);
                break;
            case `m`:
            case `M`:
                e.preventDefault();
                toggleMute();
                break;
            default:
                break;
        }
    };

    const isCard = variant === `card`;
    const isMinimal = variant === `minimal`;

    const audio = (
        <audio
            // Stable key so React reuses the same element across variant
            // switches (which otherwise reconcile it at a different child
            // index and remount it, resetting playback) — see #90.
            key={`audio-element`}
            ref={setAudioNode}
            src={src}
            autoPlay={autoPlay}
            loop={loop}
            preload={preload}
            crossOrigin={crossOrigin}
            // Hidden — the visual surface is entirely custom. We still
            // render a real <audio> so screen readers can land on the
            // element directly and so the browser's media key bindings
            // work without extra glue.
            className={`sr-only`}
        >
            {/* The browser figures out the MIME type from the URL; no
              * <source> tag needed for the single-source case. */}
        </audio>
    );

    const playButton = (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    type={`button`}
                    onClick={togglePlay}
                    aria-label={playLabel}
                    aria-pressed={status.playing}
                    size={isCard ? `icon-lg` : `icon`}
                    variant={`default`}
                    disabled={Boolean(status.error)}
                    className={cn(
                        `relative shrink-0 rounded-full shadow-sm`,
                        isCard && `h-14 w-14`
                    )}
                >
                    {status.buffering ? (
                        <Loader2 className={`animate-spin`} />
                    ) : status.playing ? (
                        <Pause className={cn(isCard && `!size-6`)} />
                    ) : (
                        <Play className={cn(`translate-x-[1px]`, isCard && `!size-6`)} />
                    )}
                </Button>
            </TooltipTrigger>
            <TooltipContent>{playLabel}</TooltipContent>
        </Tooltip>
    );

    const skipButtons = (
        <>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        type={`button`}
                        onClick={() => skipBy(-SEEK_STEP_SECONDS)}
                        aria-label={t.skipBackward}
                        size={`icon-sm`}
                        variant={`ghost`}
                    >
                        <Rewind />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>{t.skipBackward}</TooltipContent>
            </Tooltip>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        type={`button`}
                        onClick={() => skipBy(SEEK_STEP_SECONDS)}
                        aria-label={t.skipForward}
                        size={`icon-sm`}
                        variant={`ghost`}
                    >
                        <FastForward />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>{t.skipForward}</TooltipContent>
            </Tooltip>
        </>
    );

    const verborgen = (welches: `volume` | `rate` | `download` | `time`): boolean =>
        hiddenControls?.includes(welches) === true;

    // Der Lautstärkeregler liegt HINTER dem Lautsprecher-Knopf.
    //
    // Vorher stand er dauerhaft daneben und verschwand nur unterhalb des
    // `sm`-Breakpoints. Das ist die falsche Größe: Maßgeblich ist die Breite
    // des PLAYERS, nicht die des Bildschirms — eine schmale Sprechblase auf
    // einem großen Monitor zeigte den Regler weiter und nahm der Zeitleiste
    // den Platz, den sie zum Bedienen braucht.
    //
    // Im Popover liegen Stummschalten UND Lautstärke; der Knopf selbst öffnet
    // nur. Das kostet einen Klick zum Stummschalten und gewinnt dafür an jeder
    // Breite rund 80 px für die Zeitleiste.
    const volumeControl = !verborgen(`volume`) && (
        <Popover>
            <Tooltip>
                <TooltipTrigger asChild>
                    <PopoverTrigger asChild>
                        <Button
                            type={`button`}
                            aria-label={t.volume}
                            size={`icon-sm`}
                            variant={`ghost`}
                            data-testid={`audio-volume-trigger`}
                        >
                            <VolumeIcon />
                        </Button>
                    </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent>{t.volume}</TooltipContent>
            </Tooltip>
            <PopoverContent
                align={`center`}
                className={`w-auto p-2`}
                data-testid={`audio-volume-popover`}
            >
                <div className={`flex items-center gap-2`}>
                    <Button
                        type={`button`}
                        onClick={toggleMute}
                        aria-label={muteLabel}
                        size={`icon-sm`}
                        variant={`ghost`}
                    >
                        <VolumeIcon />
                    </Button>
                    <Slider
                        aria-label={t.volume}
                        value={[status.muted ? 0 : status.volume]}
                        min={0}
                        max={VOLUME_SLIDER_MAX}
                        step={0.01}
                        onValueChange={(v) => setVolume(v[0])}
                        className={`w-28`}
                        data-testid={`audio-volume-slider`}
                    />
                </div>
            </PopoverContent>
        </Popover>
    );

    const rateControl = !verborgen(`rate`) && (
        <PlaybackRateControl
            rate={status.playbackRate}
            onChange={setPlaybackRate}
            strings={{ label: t.playbackRate }}
        />
    );

    const downloadButton = downloadable && !verborgen(`download`) && src && (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button asChild size={`icon-sm`} variant={`ghost`} aria-label={t.download}>
                    <a href={src} download={downloadName} aria-label={t.download}>
                        <Download />
                    </a>
                </Button>
            </TooltipTrigger>
            <TooltipContent>{t.download}</TooltipContent>
        </Tooltip>
    );

    // Zeitanzeige mit RESERVIERTER Breite.
    //
    // `tabular-nums` allein reicht nicht: Es setzt nur
    // `font-variant-numeric`, und ob das wirkt, entscheidet die Schrift.
    // Libre Franklin (das Standardgesicht in firstdorsal) hat keine
    // Tabellenziffern — gemessen: „0:00" ist 27,26 px breit, „0:11" nur
    // 21,91 px. Die Anzeige sprang damit im Sekundentakt um mehr als 5 px,
    // und mit ihr die ganze Zeile.
    //
    // Der Platzhalter hat dieselbe FORM wie der echte Wert, besteht aber nur
    // aus Nullen — und `0` ist die breiteste Ziffer dieser Schrift (8,26 px
    // gegen 5,58 px für die `1`). Er ist damit nie schmaler als der Wert, den
    // er trägt. Beide liegen in derselben Rasterzelle übereinander: Der
    // unsichtbare bestimmt die Breite, der sichtbare wird darin gezeigt.
    //
    // `tabular-nums` bleibt: Wo die Schrift es kann, ist es die bessere
    // Lösung — der Platzhalter kostet dann schlicht nichts.
    const zeitFeld = (wert: string, ausrichtung: string) => (
        <span className={`grid`}>
            <span aria-hidden className={`invisible col-start-1 row-start-1`}>
                {wert.replace(/\d/g, `0`)}
            </span>
            <span className={cn(`col-start-1 row-start-1`, ausrichtung)}>{wert}</span>
        </span>
    );

    const timestamp = !verborgen(`time`) && (
        <span
            className={cn(
                `inline-flex items-center tabular-nums text-muted-foreground`,
                isCard ? `text-sm` : `text-xs`
            )}
            data-testid={`audio-time`}
        >
            {zeitFeld(formatAudioTimestamp(displayedTime), `text-end`)}
            <span aria-hidden className={`mx-1 opacity-50`}>
                /
            </span>
            {zeitFeld(formatAudioTimestamp(status.duration), `text-start`)}
        </span>
    );

    const errorRow = status.error && (
        <div
            role={`alert`}
            className={`flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1 text-xs text-destructive`}
        >
            <AlertCircle className={`size-3.5`} aria-hidden />
            <span>{t.errorTitle}</span>
            <Button
                size={`sm`}
                variant={`outline`}
                onClick={() => {
                    const el = audioRef.current;
                    if (!el) return;
                    el.load();
                    void el.play().catch(() => undefined);
                }}
                className={`ml-auto h-6 px-2 text-xs`}
            >
                {t.errorRetry}
            </Button>
        </div>
    );

    if (isMinimal) {
        // Minimal variant: no waveform, just a regular shadcn Slider. Use
        // SLIDER_MAX granularity so the thumb glides smoothly even on
        // long sources. The slider is the canonical seek affordance —
        // dragging commits on release through the same `seekTo` path.
        const MINIMAL_SLIDER_MAX = 1000;
        const sliderValue = status.duration > 0
            ? (displayedTime / status.duration) * MINIMAL_SLIDER_MAX
            : 0;
        // Visual-only: keep the thumb tracking the pointer without issuing
        // a seek. Fires on every value change during a drag.
        const handleMinimalSliderChange = (v: number[]): void => {
            if (!status.duration) return;
            const ratio = v[0] / MINIMAL_SLIDER_MAX;
            // Pin scrubProgress so the thumb doesn't snap back while waiting
            // for the seek to commit on pointer release.
            setScrubProgress(ratio);
        };
        // Commit: write to audio.currentTime once on pointer release (or at
        // the end of a keyboard interaction). Radix fires onValueCommit for
        // both drag-end and keyboard, so this path handles all interactions.
        const handleMinimalSliderCommit = (v: number[]): void => {
            if (!status.duration) return;
            const ratio = v[0] / MINIMAL_SLIDER_MAX;
            // Re-pin scrubProgress to cover the optimistic seekTo below until
            // the audio element's timeupdate catches up.
            setScrubProgress(ratio);
            seekTo(ratio * status.duration);
        };
        return (
            <TooltipProvider delayDuration={400}>
                <div
                    role={`region`}
                    aria-label={title ?? t.seek}
                    tabIndex={0}
                    onKeyDown={handleKeyDown}
                    data-testid={`audio-player`}
                    data-variant={`minimal`}
                    style={style}
                    className={cn(
                        `AudioPlayer flex w-full items-center gap-3 rounded-full border bg-card px-2 py-1.5 text-card-foreground shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`,
                        className
                    )}
                >
                    {playButton}
                    <div className={`flex min-w-0 flex-1 items-center gap-3`}>
                        <Slider
                            aria-label={t.seek}
                            value={[sliderValue]}
                            min={0}
                            max={MINIMAL_SLIDER_MAX}
                            step={1}
                            disabled={Boolean(status.error) || !status.duration}
                            onValueChange={handleMinimalSliderChange}
                            onValueCommit={handleMinimalSliderCommit}
                            className={`min-w-0 flex-1`}
                            data-testid={`audio-seek-slider`}
                        />
                        {timestamp}
                    </div>
                    {errorRow ? (
                        <div className={`max-w-[40%]`}>{errorRow}</div>
                    ) : (
                        <div className={`flex shrink-0 items-center gap-0.5`}>
                            {volumeControl}
                            {rateControl}
                            {downloadButton}
                        </div>
                    )}
                    {trailing ? <div className={`shrink-0`}>{trailing}</div> : null}
                    {audio}
                </div>
            </TooltipProvider>
        );
    }

    if (isCard) {
        return (
            <TooltipProvider delayDuration={400}>
                <div
                    role={`region`}
                    aria-label={title ?? t.waveform}
                    tabIndex={0}
                    onKeyDown={handleKeyDown}
                    data-testid={`audio-player`}
                    data-variant={`card`}
                    style={style}
                    className={cn(
                        `AudioPlayer relative flex w-full flex-col gap-4 overflow-hidden rounded-xl border bg-card p-4 text-card-foreground shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:items-stretch sm:gap-5`,
                        className
                    )}
                >
                    {artwork ? (
                        <div
                            className={`relative aspect-square w-full shrink-0 overflow-hidden rounded-lg bg-muted sm:w-32`}
                        >
                            <img
                                src={artwork}
                                alt={``}
                                aria-hidden
                                className={`size-full object-cover`}
                            />
                            {/* Soft inner glow that animates while playing — a
                              * single subtle motion cue tying the artwork to
                              * the player state. */}
                            <div
                                aria-hidden
                                className={cn(
                                    `pointer-events-none absolute inset-0 rounded-lg ring-1 ring-inset ring-foreground/10 transition-opacity`,
                                    status.playing ? `opacity-100` : `opacity-40`
                                )}
                            />
                        </div>
                    ) : null}

                    <div className={`flex min-w-0 flex-1 flex-col gap-2`}>
                        <div className={`flex min-w-0 items-start gap-3`}>
                            <div className={`min-w-0 flex-1`}>
                                {title ? (
                                    <h3
                                        className={`truncate text-base font-semibold tracking-tight`}
                                        title={title}
                                    >
                                        {title}
                                    </h3>
                                ) : null}
                                {subtitle ? (
                                    <p
                                        className={`truncate text-sm text-muted-foreground`}
                                        title={subtitle}
                                    >
                                        {subtitle}
                                    </p>
                                ) : null}
                                {trailing ? (
                                    <div className={`mt-1`}>{trailing}</div>
                                ) : null}
                            </div>
                            {timestamp}
                        </div>

                        <div className={`h-14 w-full`}>
                            <Waveform
                                seed={src}
                                peaks={peaks}
                                progress={progress}
                                onSeek={handleWaveformScrubProgress}
                            onSeekCommit={handleWaveformScrubCommit}
                                ariaLabel={t.waveform}
                                disabled={Boolean(status.error)}
                            />
                        </div>

                        {errorRow}

                        <div className={`flex items-center gap-1`}>
                            {playButton}
                            <div className={`flex items-center gap-0.5`}>
                                {skipButtons}
                            </div>
                            <div className={`ml-auto flex items-center gap-1`}>
                                {volumeControl}
                                {rateControl}
                                {downloadButton}
                            </div>
                        </div>
                    </div>
                    {audio}
                </div>
            </TooltipProvider>
        );
    }

    return (
        <TooltipProvider delayDuration={400}>
            <div
                role={`region`}
                aria-label={title ?? t.waveform}
                tabIndex={0}
                onKeyDown={handleKeyDown}
                data-testid={`audio-player`}
                data-variant={`bar`}
                style={style}
                className={cn(
                    // `@container`: Die Entscheidung, was bei wenig Platz
                    // weichen muss, haengt an der Breite des PLAYERS — nicht an
                    // der des Bildschirms. Ein Player in einer schmalen
                    // Sprechblase ist schmal, egal wie gross der Monitor ist.
                    // Genau dieser Denkfehler steckte vorher in `sm:flex`.
                    `AudioPlayer @container flex w-full items-center gap-3 rounded-full border bg-card px-2 py-1.5 text-card-foreground shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`,
                    className
                )}
            >
                {playButton}
                <div className={`flex min-w-0 flex-1 items-center gap-3`}>
                    <div className={`h-9 min-w-0 flex-1`}>
                        <Waveform
                            seed={src}
                            peaks={peaks}
                            progress={progress}
                            onSeek={handleWaveformScrubProgress}
                            onSeekCommit={handleWaveformScrubCommit}
                            ariaLabel={t.waveform}
                            disabled={Boolean(status.error)}
                        />
                    </div>
                    {/* Unter 22rem (352px) weicht die Zeitanzeige. Sie belegt
                        rund 67px fest — bei 320px Gesamtbreite ist das ein
                        Fuenftel, das der Zeitleiste fehlt. Die Zeit steht
                        weiterhin im Popover-freien Kartenlayout und ist hier
                        die entbehrlichste Angabe: Wer scrubben will, braucht
                        die LEISTE. */}
                    <div className={`hidden @[22rem]:block`}>{timestamp}</div>
                </div>
                {errorRow ? (
                    <div className={`max-w-[40%]`}>{errorRow}</div>
                ) : (
                    <div className={`flex shrink-0 items-center gap-0.5`}>
                        {/* Unter 16rem (256px) bleibt nur noch Abspielen und
                            die Leiste. Alles andere ist dann Zierde auf Kosten
                            der einzigen Bedienung, die hier zaehlt. */}
                        <div className={`hidden @[16rem]:flex items-center gap-0.5`}>
                            {volumeControl}
                            {rateControl}
                            {downloadButton}
                        </div>
                    </div>
                )}
                {trailing ? <div className={`shrink-0`}>{trailing}</div> : null}
                {audio}
            </div>
        </TooltipProvider>
    );
});

AudioPlayer.displayName = `AudioPlayer`;

export default AudioPlayer;
