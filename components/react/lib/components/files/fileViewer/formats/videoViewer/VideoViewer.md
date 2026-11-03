# VideoViewer

Fully-featured video player for the file-viewer dispatch. Built on
[`shaka-player`](https://github.com/shaka-project/shaka-player) (v5) so the
same component plays:

- progressive standard formats — `video/mp4`, `video/webm`, `video/ogg`, …
- adaptive streaming — DASH manifests (`application/dash+xml`) and HLS
  playlists (`application/vnd.apple.mpegurl`, `application/x-mpegurl`, …)

Shaka loads the bundle through `MediaSource Extensions` for everything,
falling back to native `<video src>` only when `shaka.Player.isBrowserSupported()`
returns false (rare — old iOS Safari, no-MSE environments).

This component is **heavy** — shaka-player is ~256 kB gzipped — so
`FileViewer` imports it via `React.lazy()`. If you render `VideoViewer`
directly, code-split it the same way unless your route always wants video
playback eagerly.

## Backend requirements

For seek + adaptive streaming to work end-to-end the file server **must**:

- support HTTP Range requests (return `206 Partial Content` with
  `Content-Range` + `Accept-Ranges: bytes`),
- include `Content-Range`, `Accept-Ranges`, `Content-Length`, and
  `Content-Type` in CORS `Access-Control-Expose-Headers` so Shaka can read
  them from JS.

Without the exposed headers, progressive playback works but DASH/HLS
manifests fail to load segments.

## Controls

The control bar is built entirely from `lib/components/ui/` primitives
(`Button`, `Slider`, `DropdownMenu`, `Tooltip`) — no raw HTML controls. It
auto-hides 2.5 s after the last pointer movement during playback and
re-appears on the next move, click, or while paused.

| Affordance         | Primitive                     |
| ------------------ | ----------------------------- |
| Play / pause       | `Button` (icon)               |
| Seek               | `Slider` (with preview tooltip) |
| Volume + mute      | `Slider` + `Button`           |
| Quality selector   | `DropdownMenu` (shows ABR's active pick when on Auto) |
| Captions selector  | `DropdownMenu` (only when text tracks exist) |
| Playback rate      | `Popover` slider 0.25× – 3× plus preset chips |
| Autoplay next      | `Switch` (only when `onAutoplayNextChange` is provided) |
| Actions slot       | Consumer-provided `ReactNode` (`actions` prop) |
| Picture-in-picture | `Button` (Tooltip)            |
| Fullscreen         | `Button` (Tooltip)            |

### Touch-target density exemption

The control-bar buttons use `Button size="icon-sm"` (`size-8`, 32 px) — below
the 44 px WCAG 2.5.5 minimum. This is a **deliberate, documented exemption** in
the same spirit as the dense-control exemptions in the package `CLAUDE.md`
("Touch-target density exemption"): a media control bar is a packed,
pointer-primary toolbar where play, mute, quality, captions, PiP and fullscreen
sit shoulder-to-shoulder over the video. Growing each to a 44 px hit area would
overlap neighbours and steal clicks, and would cover a large slice of the
picture on small players. The buttons stay keyboard-focusable with visible
focus rings and meet the WCAG 2.5.8 AA (24 px, target-spacing exception) intent
via adjacent spacing. Standalone media controls that are **not** part of this
dense bar are not covered by this exemption.

### Seek bar — drag, commit, preview

The seek bar is split into three distinct visual states so the user is never
misled about what the player is doing.

| State               | What the slider shows                              |
| ------------------- | -------------------------------------------------- |
| Idle                | `currentTime` of the underlying `<video>` element. |
| Dragging            | The pointer's position. The main `<video>` is **also** scrubbed live (throttled to one seek per animation frame) so the player canvas shows the new frame as the cursor moves. |
| Released, buffering | Pinned to the release position until the video's `currentTime` arrives within 0.6 s of the seek target (5 s watchdog fallback). The slider does **not** snap back to the pre-seek position while the player is still loading the new range. |

Above the seek bar a floating tooltip surfaces every hovered / dragged
position:

- The **timestamp pill** is always rendered as soon as the pointer enters
  the bar (or a drag begins) — even for sources that can't produce a frame.
- The **thumbnail tile** appears whenever the consumer is wired up to
  produce previews (image-track manifest or `video/*` source for the
  frame-grab fallback). While the frame for the current time is still
  being decoded, the tile shows an empty placeholder with a spinner
  instead of holding on to the previously-decoded tile — the user never
  sees a thumbnail that doesn't match where the cursor is.
- Thumbnail requests **coalesce**: only the most-recent pending time
  actually drives a seek on the hidden grabber video. Intermediate
  positions the cursor passed over are skipped, so drag-scrub stays
  close to live instead of crawling through every queued frame.

### Preview-thumbnail sources

In priority order, the `VideoViewer` looks up the tile via:

1. **Native image tracks** — `shaka.player.getImageTracks()` is non-empty,
   meaning the manifest exposes a sprite-sheet thumbnail adaptation set
   (e.g. DASH `AdaptationSet contentType="image"` with
   `EssentialProperty schemeIdUri="http://dashif.org/guidelines/thumbnail_tile"`).
   These are typically pre-generated by the packager (Shaka Packager, AWS
   MediaConvert, Bento4, …) at ingest time.
2. **Frame-grab fallback** — for plain `video/*` sources without image
   tracks. `VideoFrameGrabber` mounts a hidden, off-screen `<video>` +
   `<canvas>` pair, seeks the hidden video to the requested time, and
   draws the current frame into a 160 × 90 box. The blob URLs are LRU-
   cached (32 entries) so repeat hovers don't redo the work.
   - Requires CORS — the source must return `Access-Control-Allow-Origin`
     so the canvas isn't tainted. Tainted canvases throw `SecurityError`
     in `drawImage` / `toBlob`, in which case the SeekPreview gracefully
     drops back to timestamp-only.
   - Requires HTTP Range support on the file URL (already needed for
     normal playback seek).
   - DASH / HLS sources **cannot** use the frame grabber — a plain
     `<video src>` can't decode a manifest. Adaptive streams without an
     image track render timestamp-only previews.
3. **Timestamp-only** — when neither path is available.

The hidden grabber `<video>` lives inside a `1 × 1 px`, `position: fixed`,
`opacity: 0` host appended to `document.body`. Modern Chromium throttles
media on **detached** elements (the `seeked` event may never fire), so the
host element is required even though it's never visually presented.

### Chapters

Pass a `chapters: ReadonlyArray<Chapter>` prop and the seek bar grows
YouTube-style tick marks at every chapter boundary. The hover/drag tooltip
surfaces the matching chapter title above the timestamp, so the user sees
both *where in the clip* and *which chapter* at a glance.

```ts
interface Chapter {
    readonly id: string;            // React key only
    readonly title: string;          // shown in the tooltip
    readonly startTime: number;      // seconds
    readonly endTime?: number;       // optional; defaults to the next chapter's start
}
```

Chapters are sorted by `startTime` before rendering, so the consumer
doesn't have to. A chapter starting at `0` skips its tick (the bar's left
edge already marks the boundary). Sources that don't ship chapters omit
the prop entirely — the tooltip falls back to timestamp-only.

### Touch gestures — `gestures`

Set `gestures` to enable the YouTube-mobile-style gesture layer. It is
**touch-only** (`pointerType === "touch"`) and attaches to the wrapper
element plus the `<video>` `currentTime` APIs — the shaka lifecycle is
untouched. Mouse pointers keep the desktop behaviour (click = play/pause,
double-click = fullscreen) even when the layer is enabled.

| Gesture                          | Action                                                                 |
| -------------------------------- | ---------------------------------------------------------------------- |
| Single tap                       | Toggles control visibility **after ~250 ms**, so a second tap can cancel it |
| Double-tap, outer left/right third | Seeks ∓10 s (side follows writing direction: in RTL the physical right third seeks backward) |
| More taps within ~800 ms         | Accumulate 10/20/30… with an ephemeral `+20 s`-style indicator on the tapped side |

The accumulation burst resets once no tap arrived within the ~800 ms reset
window; the indicator fades out with exactly that window (a timer clears it,
the CSS animation is cosmetic). Each step commits to `video.currentTime`
immediately against the burst's base position, so 10/20/30 lands even before
any `timeupdate` confirms an earlier seek.

Jellyfin-parity constraint (B6): a gesture seek neither shows nor re-arms the
2.5 s auto-hide timer — only a deliberate single-tap toggle touches control
visibility (hiding cancels any pending auto-hide; revealing re-arms through
the same path as every other deliberate reveal). Double-taps work while
paused.

```tsx
<VideoViewer src={SRC} mimeType={MIME} name={`Sintel`} gestures />
```

### Swipe fullscreen — `swipeFullscreen`

Vertical touch swipes drive fullscreen:

- **Swipe up** enters fullscreen through the existing wrapper mechanism and
  then attempts a landscape lock via the Screen Orientation API — feature-
  detected (`screen.orientation.lock`), with both sync throws and rejected
  promises swallowed, so fullscreen itself never fails on devices without
  support.
- **Swipe down** exits fullscreen **only when this player owns the session**
  (`document.fullscreenElement === wrapper`) — it never tears down another
  element's fullscreen — releasing the orientation lock symmetrically.

Horizontal drags (scrub-like) and short movements are ignored. Devices
without touch see no behaviour change.

```tsx
<VideoViewer src={SRC} mimeType={MIME} name={`Sintel`} swipeFullscreen />
```

### Persistent progress bar — `persistentProgress`

A slim floating bar docked above the bottom edge shows position + buffered
extent, synced from the video element's `timeupdate` / `progress` events
(works identically on the shaka/MSE and native-fallback paths). It stays
visible while the control bar is auto-hidden during playback; when the
controls show, their full interactive seek row takes over instead. Both
fills anchor to the logical inline start, so `dir="rtl"` mirrors them like
the Radix seek slider. Tapping the collapsed bar reveals the controls.

```tsx
<VideoViewer src={SRC} mimeType={MIME} name={`Sintel`} persistentProgress />
```

### Autoplay next — `autoplayNext` / `onAutoplayNextChange`

A controlled autoplay-next switch renders in the right-hand control cluster
**only** when `onAutoplayNextChange` is provided — mirroring how the
captions button appears only when text tracks exist. State lives in the
parent; toggles flow through the callback so the consumer persists it
(server-side queue state etc.) and feeds the result back via `autoplayNext`.

```tsx
const [autoplayNext, setAutoplayNext] = useState(false);
<VideoViewer
    src={SRC}
    mimeType={MIME}
    autoplayNext={autoplayNext}
    onAutoplayNextChange={(enabled) => {
        setAutoplayNext(enabled); // + persist to your backend here
    }}
/>
```

Pair it with `onEnded` to advance the queue:

```tsx
<VideoViewer src={SRC} mimeType={MIME} onEnded={() => playNextEpisode()} />
```

### Actions slot — `actions`

Pass any `ReactNode` to `actions` and it renders at the head of the top-right
control cluster (before quality/captions/rate/PiP/fullscreen). Consumers
inject library buttons with their own tooltips — e.g. an info button that
toggles a metadata overlay rendered by the consumer on top of the player.

```tsx
<VideoViewer
    src={SRC}
    mimeType={MIME}
    actions={
        <Button size={`icon-sm`} aria-label={`Media info`} onClick={() => setShowInfo(true)}>
            <Info />
        </Button>
    }
/>
```

### Keyboard shortcuts

The wrapper is `tabIndex={0}`; once focused these bindings fire (none claim
modifier-combined keys, so browser shortcuts keep working):

| Keys             | Action                          |
| ---------------- | ------------------------------- |
| `Space`, `k`     | Toggle play / pause             |
| `←` / `→`        | Seek ±5 s                       |
| `↑` / `↓`        | Volume ±10 %                    |
| `m`              | Toggle mute                     |
| `f`              | Toggle fullscreen               |
| `p`              | Toggle picture-in-picture       |
| `c`              | Toggle captions                 |
| `<` / `>`        | Slower / faster playback rate   |

## Lifecycle

- `componentDidMount` checks `shaka.Player.isBrowserSupported()`. If false,
  switches to the native `<video controls>` fallback path and skips Shaka.
  Otherwise constructs one `shaka.Player`, attaches it to the `<video>`
  ref, subscribes Shaka events (`trackschanged`, `adaptation`, `buffering`,
  `error`) and DOM events (`timeupdate`, `loadedmetadata`, `play`, `pause`,
  `volumechange`, `ratechange`, `ended`, `enterpictureinpicture`,
  `leavepictureinpicture`), then `player.load(src)`.
- `componentDidUpdate` re-`load`s the existing player on `src` change — the
  player instance is **not** torn down between sources.
- `componentWillUnmount` flips a `cancelled` flag (StrictMode-safe) and
  fires `player.destroy()`.

## Props

| Prop        | Type                          | Notes                                                                 |
| ----------- | ----------------------------- | --------------------------------------------------------------------- |
| `src`       | `string` (required)           | Resolved URL: a file URL or a manifest URL (DASH/HLS).                |
| `mimeType`  | `string` (required)           | Drives behaviour & rendered in the aria-label.                        |
| `name`      | `string`                      | Surfaced as the wrapper's `aria-label`.                               |
| `autoplay`  | `boolean`                     | Defaults to `false`. Use with `muted` for muted-autoplay friendliness. |
| `muted`     | `boolean`                     | Initial muted state.                                                  |
| `loop`      | `boolean`                     | Loop playback when ended.                                             |
| `poster`    | `string`                      | Forwarded to `<video poster>`.                                        |
| `chapters`  | `ReadonlyArray<Chapter>`      | YouTube-style chapters. When provided, renders tick marks on the seek bar and surfaces chapter titles in the hover/drag tooltip. See "Chapters" section above. |
| `gestures`  | `boolean`                     | Defaults to `false`. Touch gesture layer — see "Touch gestures".      |
| `persistentProgress` | `boolean`            | Defaults to `false`. Slim floating position + buffered bar — see "Persistent progress bar". |
| `swipeFullscreen` | `boolean`              | Defaults to `false`. Vertical touch swipes toggle fullscreen (+ landscape lock) — see "Swipe fullscreen". |
| `autoplayNext` | `boolean`                  | Controlled autoplay-next flag; switch renders only with `onAutoplayNextChange`. |
| `onAutoplayNextChange` | `(enabled: boolean) => void` | Presence gates the autoplay switch; persistence is the consumer's job. |
| `onEnded`   | `() => void`                  | Fired from the video `ended` event.                                   |
| `actions`   | `ReactNode`                   | Extra icon-button slot in the top-right control cluster.               |
| `strings`   | `Partial<VideoViewerStrings>` | Override built-in English labels (aria + tooltips). Consumers that own translation should wire this. |
| `className` | `string`                      |                                                                       |
| `style`     | `CSSProperties`               |                                                                       |

## States

- **Loading** — `Loader2` spinner overlay while shaka is buffering / loading
  metadata.
- **Playing / paused** — control bar visible while paused, auto-hides during
  playback after 2.5 s of pointer idle.
- **Persistent progress** — with `persistentProgress`, a slim position +
  buffered bar replaces the hidden control bar during playback; the gesture
  layer (`gestures`) may additionally flash an ephemeral seek indicator on
  the tapped side.
- **Error** — translated error overlay with a Retry button that re-loads
  the same `src`. Triggered by either the Shaka `error` event or a load
  rejection.
- **Native fallback** — `shaka.Player.isBrowserSupported()` returned false.
  The custom control bar (and all custom overlays driven by the new props)
  is hidden and `<video controls>` shows native chrome instead.

## Notes

- Shaka v5 removed `setTextTrackVisibility`. Captions visibility is
  expressed by selecting (`selectTextTrack(track)`) or unselecting
  (`selectTextTrack(null)`) a text track.
- ABR auto-selection is toggled via `player.configure({abr: {enabled}})`;
  picking a specific quality also disables ABR until the user picks
  **Auto** again.
- The video element is `playsInline` so iOS doesn't hijack into native
  fullscreen the moment playback starts — fullscreen happens via the
  wrapper's `requestFullscreen()` so our custom controls stay on top.
