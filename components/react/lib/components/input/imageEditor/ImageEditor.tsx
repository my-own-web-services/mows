/**
 * `<ImageEditor>` — a portable, fully offline non-destructive image editor.
 *
 * Shows a <canvas> WYSIWYG preview and applies the edit stack in the same order
 * as the canonical bake in `renderEditedCanvas` (renderEdits.ts):
 *   1. exposure / contrast / saturation — applyAdjustmentsToImageData()
 *   2. curves        — applyColorCurvesToImageData()
 *   3. heal / censor_regions / brush_strokes — applyHealSpot / applyCensorRegion / applyBrushStroke
 *   4. rotation_deg  — applied LAST, over the already-baked (censored) pixels
 *   5. crop          — normalised crop of the post-rotation image
 *
 * Rotation comes AFTER the pixel ops so a censor/heal placed at full-image
 * coordinates rotates WITH the image and stays on its feature (#182). In the LIVE
 * view rotation is realised as a CSS transform on the canvas wrapper over the
 * already-censored canvas — precisely so it matches the bake's rotation-after-censor
 * order; the committed-crop bake and export apply the same order in pixels.
 *
 * The component is CONTROLLED and has no network/store/app coupling — see
 * {@link ImageEditorProps}.
 */
import {
    forwardRef,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
} from "react";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import {
    LuBandage,
    LuChevronsUpDown,
    LuDownload,
    LuEye,
    LuEyeOff,
    LuImage,
    LuLoaderCircle,
    LuRotateCcw,
    LuSearch,
    LuSettings2,
    LuSlidersHorizontal,
    LuTrash2,
    LuWandSparkles,
    LuZoomIn,
    LuZoomOut,
} from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SliderField } from "../sliderField/SliderField";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import ColorCurves from "../colorCurves/ColorCurves";
import {
    applyColorCurvesToImageData,
    computeColorCurvesHistogram,
    type ColorCurvesHistogram,
    type ColorCurvesValue,
} from "../colorCurves/applyCurves";
import type { BrushStroke, CensorRegion, CropRect, HealSpot, ImageEdits } from "./types";
import { DEFAULT_IMAGE_EDITOR_STRINGS, type ImageEditorStrings } from "./strings";
import { curvesFromArrays, curvesToArrays } from "./curves";
import {
    BLUR_DEFAULT_STRENGTH,
    BLUR_MAX_FRAC,
    applyAdjustmentsToImageData,
    applyBrushStroke,
    applyCensorRegion,
    applyHealSpot,
    blurRadiusPx,
    computeAutoStraightenAngle,
    coverScaleForRotation,
    revealSpotsHighPass,
} from "./imageEditHelpers";
import {
    type Dims,
    type HandleId,
    type OrientedBox,
    type Pt,
    CORNER_IDS,
    SIDE_IDS,
    angleAround,
    boxPivot,
    handleCursor,
    hitTest,
    moveBox,
    movePivot,
    resizeBox,
    rotateBox,
    worldHandlePoint,
} from "./transformBox";
import {
    ASPECT_PRESETS,
    clampCrop,
    fullCrop,
    isFullCrop,
    aspectCrop,
    ratioToNorm,
} from "./cropFrame";
import { downloadEditedImage, renderEditedCanvas } from "./renderEdits";
import { derivePreviewSource, previewEdgeForZoom } from "./previewSource";
import {
    acquireEditEngine,
    detectSpots,
    initEditEngineWorker,
    isEditEngineSourceCurrent,
    isEditEngineSupported,
    isEditEngineWorkerReady,
    releaseEditEngine,
    renderEditedBlobFromWorkerSource,
    renderPreview,
    setSourceFromElement,
} from "./editEngineClient";
import { readNum } from "./storageNum";
import { resolveRotationCrop } from "./rotationCrop";

// ---------------------------------------------------------------------------
// Editor tabs — the editing menu is a right-side sidebar whose category icons
// act as tabs (#103). Each tab renders its own editing components.
// ---------------------------------------------------------------------------

type EditorTab = `censor` | `spot` | `rotate` | `adjustments`;

// CurvesValue conversion helpers (API number[][] ↔ MOWS {x,y}) live in
// `@/lib/curves` so the live preview and the publish-master render (#107) agree.

// ---------------------------------------------------------------------------
// Drawing-rect during drag (normalised coords) + region ⇄ transform box (#94/#118)
// ---------------------------------------------------------------------------

interface DragRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Drop focus from whatever control currently holds it (e.g. a dialog's auto-focused
 *  close button) when a canvas drag starts — otherwise pressing Shift to snap a
 *  rotation re-asserts that control's focus-visible ring, which reads as the editor's
 *  outer frame "lighting up" mid-drag (#142). */
const blurActiveElement = (): void => {
    const el = document.activeElement;
    if (el instanceof HTMLElement) el.blur();
};

/** Default tool sizes (fraction of image width) + feather. Also the double-click
 *  reset targets for the brush/spot sliders, and the first-use localStorage fallback. */
const DEFAULT_BRUSH_RADIUS = 0.08;
const DEFAULT_BRUSH_FEATHER = 0.4;
const DEFAULT_SPOT_RADIUS = 0.02;
const DEFAULT_SPOT_FEATHER = 0.5;

/** True when `el` is a focusable interactive control (button, link, form field, custom
 *  widget). The editor's global Space/Enter shortcuts must NEVER `preventDefault` while
 *  such a control is focused — Space/Enter are that control's own activation keys, and
 *  hijacking them breaks keyboard operability for every button on the page (#238). */
const isInteractiveElement = (el: Element | null): boolean => {
    if (!(el instanceof HTMLElement)) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (
        tag === `INPUT` ||
        tag === `TEXTAREA` ||
        tag === `SELECT` ||
        tag === `BUTTON` ||
        tag === `SUMMARY` ||
        (tag === `A` && el.hasAttribute(`href`))
    ) {
        return true;
    }
    const role = el.getAttribute(`role`);
    return (
        role === `button` ||
        role === `checkbox` ||
        role === `switch` ||
        role === `tab` ||
        role === `menuitem` ||
        role === `slider`
    );
};

/** True only for TEXT-EDITING controls where Space must type a space (never pan or
 *  activate). Narrower than {@link isInteractiveElement}: a focused button/tab/slider
 *  is interactive but NOT text-editing, so Space over it can pan the canvas (#172). */
const isTextEditingElement = (el: Element | null): boolean => {
    if (!(el instanceof HTMLElement)) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    return tag === `INPUT` || tag === `TEXTAREA` || tag === `SELECT`;
};

/** The editor's root marker — used to tell whether the focused control belongs to
 *  THIS editor (Space should pan) or to the surrounding page (Space keeps its own
 *  meaning, e.g. activating a page button). */
const EDITOR_ROOT_SELECTOR = `[data-testid="image-editor"]`;

/** The largest box of `imgW×imgH` aspect that fits INSIDE `areaW×areaH` (contain).
 *  Returns null for degenerate inputs. Drives the portrait-fit fix (#179). */
const containFit = (
    areaW: number,
    areaH: number,
    imgW: number,
    imgH: number,
): { w: number; h: number } | null => {
    if (areaW <= 0 || areaH <= 0 || imgW <= 0 || imgH <= 0) return null;
    const scale = Math.min(areaW / imgW, areaH / imgH);
    return { w: imgW * scale, h: imgH * scale };
};

/** Normalised rect from two corner points, clamped to the image edges.
 *  Clamping is what makes a drag that leaves the image commit to the EDGE (#101). */
const rectFromPoints = (a: { x: number; y: number }, b: { x: number; y: number }): DragRect => {
    const x = clamp01(Math.min(a.x, b.x));
    const y = clamp01(Math.min(a.y, b.y));
    const x2 = clamp01(Math.max(a.x, b.x));
    const y2 = clamp01(Math.max(a.y, b.y));
    return { x, y, w: x2 - x, h: y2 - y };
}

/** A censor region as an oriented transform box for {@link transformBox} (#118). */
const regionToBox = (r: CensorRegion): OrientedBox => {
    return {
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        rotation: r.rotation_deg ?? 0,
        pivot: r.pivot ?? null,
    };
}

/** Fold a transformed box back into a region, preserving its `kind`. A zero
 *  rotation / centre pivot are stored as absent to keep the data tidy. */
const boxToRegion = (orig: CensorRegion, b: OrientedBox): CensorRegion => {
    return {
        ...orig,
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        rotation_deg: Math.abs(b.rotation) < 1e-6 ? undefined : b.rotation,
        pivot: b.pivot ? { x: b.pivot.x, y: b.pivot.y } : undefined,
    };
}

/** The crop rectangle as an oriented transform box (#120). */
const cropToBox = (c: CropRect): OrientedBox => {
    return { x: c.x, y: c.y, w: c.w, h: c.h, rotation: c.rotation_deg ?? 0, pivot: c.pivot ?? null };
}

/** Fold a transformed box back into a crop rect (#120). */
const boxToCrop = (b: OrientedBox): CropRect => {
    return {
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        rotation_deg: Math.abs(b.rotation) < 1e-6 ? undefined : b.rotation,
        pivot: b.pivot ? { x: b.pivot.x, y: b.pivot.y } : undefined,
    };
}

/** Enforce an aspect ratio after a (rotation-aware) resize, keeping the anchor
 *  (opposite handle) corner fixed in the box's local frame (#120). */
const enforceBoxAspect = (nb: OrientedBox, handle: HandleId, ratioNorm: number): OrientedBox => {
    if (handle === `n` || handle === `s`) {
        // Height driven → width follows, centred horizontally.
        const w = nb.h * ratioNorm;
        const cx = nb.x + nb.w / 2;
        return { ...nb, x: cx - w / 2, w };
    }
    // Width driven (e/w side or any corner) → height follows.
    const h = nb.w / ratioNorm;
    if (handle.length === 2) {
        // Corner: keep the anchored vertical edge fixed.
        const north = handle.includes(`n`); // dragging a north corner → bottom is anchor
        const y = north ? nb.y + nb.h - h : nb.y;
        return { ...nb, y, h };
    }
    // e/w side: centre vertically.
    const cy = nb.y + nb.h / 2;
    return { ...nb, y: cy - h / 2, h };
}

/** The corner + side handle ids, in render order. */
const ALL_HANDLE_IDS: HandleId[] = [...CORNER_IDS, ...SIDE_IDS];


/** Hit-test tolerances (display pixels). The pivot uses a tighter target so a
 *  body-move near the centred pivot still wins (#118). */
const HIT_OPTS = { handleTolPx: 12, rotateMarginPx: 26, pivotTolPx: 8 };
/** Containment-only options for selecting a non-active region by its body. */
const BODY_ONLY_OPTS = { handleTolPx: 0, rotateMarginPx: 0 };

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * A portable, offline non-destructive image editor (#157 et al.). Renders a
 * WYSIWYG canvas preview + an editing sidebar (Adjustments/Curves, Straighten/
 * Crop, Censor, Spot removal) entirely client-side. It is CONTROLLED: pass the
 * decoded `source` image and the `edits` value, and receive every change via
 * `onEditsChange`. No network, store, or app coupling — persistence, undo, and
 * publishing are the parent's responsibility (via `onEditsChange` / `onExport`).
 */
export interface ImageEditorProps {
    /** The decoded source image to edit. */
    source: HTMLImageElement | HTMLCanvasElement | ImageData;
    /** The current non-destructive edit stack (controlled). */
    edits: ImageEdits;
    /** Called with the next edits whenever the user changes anything. */
    onEditsChange: (next: ImageEdits) => void;
    /** When true the tools are hidden and the image is shown read-only. */
    readOnly?: boolean;
    /** When true, the censor regions are outlined on the image even OUTSIDE the
     *  censor tool / read-only mode — a "show where the censored areas are" toggle
     *  the host drives from its own UI (#178). Non-interactive. */
    highlightCensorRegions?: boolean;
    /** Called with the rendered master when the user clicks Export (#107). */
    onExport?: (blob: Blob, mime: string) => void;
    /** MIME type for the exported / downloaded image. Defaults to `"image/png"`. */
    exportMime?: string;
    /** Encoder quality 0..1 for lossy `exportMime` (JPEG/WebP). Ignored for PNG. */
    exportQuality?: number;
    /** Called with a human-readable message on a recoverable failure (e.g. export). */
    onError?: (message: string) => void;
    /** Override any subset of the English default strings. */
    strings?: Partial<ImageEditorStrings>;
    /**
     * Prefix for the `localStorage` keys that persist the last-used brush/spot
     * radius + feather across reloads. Defaults to `"mows-image-editor"`. Set a
     * per-app value to keep two consumers' tool sizes from bleeding into each other.
     */
    storageNamespace?: string;
    className?: string;
    /** Inline styles forwarded to the root wrapper `<div>`. */
    style?: CSSProperties;
}

const ImageEditorImpl = forwardRef<HTMLDivElement, ImageEditorProps>((
    {
        source,
        edits,
        onEditsChange,
        readOnly = false,
        highlightCensorRegions = false,
        onExport,
        onError,
        exportMime = `image/png`,
        exportQuality,
        strings,
        storageNamespace = `mows-image-editor`,
        className: rootClassName,
        style,
    },
    _ref,
) => {
    // i18n resolution order (#163): English defaults < library translation from
    // `MowsContext` (so German apps get German UI without hand-wiring every string) <
    // the explicit `strings` prop (highest precedence, keeps the component portable when
    // used outside a `<MowsProvider>`). `useContext` returns `undefined` with no provider,
    // so the bare defaults + prop still work standalone.
    const ctx = useContext(MowsContext);
    const contextStrings = ctx?.t.imageEditor;
    const mergedStrings = useMemo<ImageEditorStrings>(
        () => ({ ...DEFAULT_IMAGE_EDITOR_STRINGS, ...contextStrings, ...strings }),
        [contextStrings, strings],
    );
    const t = useMemo(() => ({ imageEdit: mergedStrings }), [mergedStrings]);

    // localStorage keys for the persisted brush/spot sizes, namespaced per consumer.
    const storageKeys = useMemo(
        () => ({
            brushRadius: `${storageNamespace}_brush_radius`,
            brushFeather: `${storageNamespace}_brush_feather`,
            spotRadius: `${storageNamespace}_spot_radius`,
            spotFeather: `${storageNamespace}_spot_feather`,
        }),
        [storageNamespace],
    );

    // The editing sidebar is part of the editor and is shown directly whenever the
    // image is editable — there is no floating-action-button to reveal it (a collapsed
    // chrome, if wanted, is the host's concern, not the editor's).
    const editorOpen = !readOnly;
    const [activeTab, setActiveTab] = useState<EditorTab>(`adjustments`);

    // Controlled edits: the parent owns the value; every change flows out through
    // `onEditsChange`. `editsRef` holds the latest value so the functional updater
    // form `setEdits(prev => …)` used throughout reads fresh state.
    const editsRef = useRef(edits);
    editsRef.current = edits;
    const setEdits = useCallback(
        (u: ImageEdits | ((prev: ImageEdits) => ImageEdits)) => {
            const next =
                typeof u === `function` ? (u as (p: ImageEdits) => ImageEdits)(editsRef.current) : u;
            onEditsChange(next);
        },
        [onEditsChange],
    );

    // Censor kind selector
    const [censorKind, setCensorKind] = useState<`black` | `blur`>(`black`);
    // Adjustable blur strength for blur censoring (#121); 0..1.
    const [blurStrength, setBlurStrength] = useState(0.35);
    // Censor tool: rectangle layers (#94) or the soft-edge freehand brush (#106).
    const [censorTool, setCensorTool] = useState<`rect` | `brush`>(`rect`);
    // Brush parameters (radius is a fraction of image width; feather 0..1).
    // Brush radius as a fraction of the image WIDTH (WYSIWYG: it scales with the
    // full-res master, not a fixed on-screen pixel count). Default = a deliberate
    // ~8% of the width — a useful censoring size, not an arbitrary 20px (#159). The
    // last-used radius + feather PERSIST across images and reloads (#168), so you
    // don't reset the brush on every image; only the very first use falls back.
    const [brushRadius, setBrushRadius] = useState(() => readNum(storageKeys.brushRadius, DEFAULT_BRUSH_RADIUS, 0.01, 0.25));
    const [brushFeather, setBrushFeather] = useState(() => readNum(storageKeys.brushFeather, DEFAULT_BRUSH_FEATHER, 0, 1));
    // Persist the last-used brush/spot size + feather, but DEBOUNCED (#243): an Alt-drag
    // resize updates these on every pointermove frame, and a synchronous localStorage.setItem
    // per frame stalls the drag. Each new value reschedules the write; only the value the
    // gesture settles on (≥300 ms idle) actually hits storage.
    useEffect(() => {
        const id = setTimeout(() => {
            try {
                localStorage.setItem(storageKeys.brushRadius, String(brushRadius));
            } catch {
                /* storage disabled — non-fatal */
            }
        }, 300);
        return () => clearTimeout(id);
    }, [brushRadius, storageKeys.brushRadius]);
    useEffect(() => {
        const id = setTimeout(() => {
            try {
                localStorage.setItem(storageKeys.brushFeather, String(brushFeather));
            } catch {
                /* storage disabled — non-fatal */
            }
        }, 300);
        return () => clearTimeout(id);
    }, [brushFeather, storageKeys.brushFeather]);
    // The in-progress brush stroke (rendered live until pointer-up commits it).
    // The ref mirrors the state so the pointer-up handler reads the latest stroke
    // without committing inside a setState updater (which React StrictMode would
    // double-invoke, appending the stroke twice).
    const [pendingStroke, setPendingStroke] = useState<BrushStroke | null>(null);
    const pendingStrokeRef = useRef<BrushStroke | null>(null);
    // Live brush footprint ring (#128/#149): a thin circle the size of the brush
    // that REPLACES the (hidden) OS cursor and tracks the pointer EXACTLY. It is
    // positioned imperatively via refs — not React state — so there is zero render
    // lag and no visible centre point (the ring centre is the cursor).
    const brushRingRef = useRef<HTMLDivElement>(null);
    const brushFeatherRingRef = useRef<HTMLDivElement>(null);
    const positionBrushRing = useCallback(
        (x: number, y: number, radius: number, feather: number, resizing: boolean) => {
            const ring = brushRingRef.current;
            if (ring) {
                ring.style.display = `block`;
                ring.style.left = `${x * 100}%`;
                ring.style.top = `${y * 100}%`;
                ring.style.width = `${radius * 2 * 100}%`;
                ring.dataset.resizing = resizing ? `true` : `false`;
            }
            const fring = brushFeatherRingRef.current;
            if (fring) {
                if (feather > 0) {
                    fring.style.display = `block`;
                    fring.style.left = `${x * 100}%`;
                    fring.style.top = `${y * 100}%`;
                    fring.style.width = `${radius * (1 - feather) * 2 * 100}%`;
                } else {
                    fring.style.display = `none`;
                }
            }
        },
        [],
    );
    const hideBrushRing = useCallback(() => {
        if (brushRingRef.current) brushRingRef.current.style.display = `none`;
        if (brushFeatherRingRef.current) brushFeatherRingRef.current.style.display = `none`;
    }, []);
    const setStroke = useCallback((s: BrushStroke | null) => {
        pendingStrokeRef.current = s;
        setPendingStroke(s);
    }, []);

    // ── Spot removal / heal tool (#157) ────────────────────────────────────────
    // Heal (seamless) vs Clone (direct copy); a soft, smaller default than the
    // censor brush — dust spots are tiny. Size + feather PERSIST across images and
    // reloads, like the brush (#168).
    const [spotKind, setSpotKind] = useState<`heal` | `clone`>(`heal`);
    const [spotRadius, setSpotRadius] = useState(() =>
        readNum(storageKeys.spotRadius, DEFAULT_SPOT_RADIUS, 0.004, 0.12),
    );
    const [spotFeather, setSpotFeather] = useState(() =>
        readNum(storageKeys.spotFeather, DEFAULT_SPOT_FEATHER, 0, 1),
    );
    useEffect(() => {
        const id = setTimeout(() => {
            try {
                localStorage.setItem(storageKeys.spotRadius, String(spotRadius));
            } catch {
                /* storage disabled — non-fatal */
            }
        }, 300);
        return () => clearTimeout(id);
    }, [spotRadius, storageKeys.spotRadius]);
    useEffect(() => {
        const id = setTimeout(() => {
            try {
                localStorage.setItem(storageKeys.spotFeather, String(spotFeather));
            } catch {
                /* storage disabled — non-fatal */
            }
        }, 300);
        return () => clearTimeout(id);
    }, [spotFeather, storageKeys.spotFeather]);
    // "Visualize spots" (#157): a view-only high-pass overlay that makes faint
    // dust/sensor spots on smooth areas (sky) pop out. Never baked into the master.
    const [visualizeSpots, setVisualizeSpots] = useState(false);
    // Lightroom-style "Visualize spots" sensitivity (0..1): drag it up to reveal ever-fainter
    // dust. The button toggles the view; the slider sets how sensitive the reveal is.
    const [visualizeAmount, setVisualizeAmount] = useState(0.5);
    // The in-progress heal spot (target + draggable source) rendered live until
    // pointer-up commits it. The ref mirrors the state so pointer-up commits once.
    const [pendingSpot, setPendingSpot] = useState<HealSpot | null>(null);
    const pendingSpotRef = useRef<HealSpot | null>(null);
    const setSpot = useCallback((s: HealSpot | null) => {
        pendingSpotRef.current = s;
        setPendingSpot(s);
    }, []);
    // Dragging a committed spot's target/source ring buffers the new position LOCALLY and
    // commits through `onEditsChange` exactly once on pointer-up — mirroring pendingRegion /
    // pendingCrop. Writing straight through per pointermove flooded the parent with hundreds
    // of intermediate ImageEdits (undo entries / saves) for one ring drag (#243).
    const [pendingSpotEdit, setPendingSpotEdit] = useState<{ idx: number; spot: HealSpot } | null>(null);
    const pendingSpotEditRef = useRef<{ idx: number; spot: HealSpot } | null>(null);
    const setSpotEditLive = useCallback((v: { idx: number; spot: HealSpot } | null) => {
        pendingSpotEditRef.current = v;
        setPendingSpotEdit(v);
    }, []);

    // Zoom / pan (CSS transform on the canvas wrapper; values computed at runtime)
    const [zoom, setZoom] = useState(1);
    const [panX, setPanX] = useState(0);
    const [panY, setPanY] = useState(0);

    // The canvas IS the editing surface, so it is always mounted (the original
    // browse-vs-canvas split was an app-level navigation optimisation that does
    // not belong in the portable component).

    // Censor drawing is armed only while the editor is open on the censor tab.
    const censorArmed = editorOpen && activeTab === `censor` && !readOnly;
    // Spot removal / heal is armed only on the spot tab (#157).
    const spotArmed = editorOpen && activeTab === `spot` && !readOnly;
    // The crop/straighten frame is active on the rotate tab (#110).
    const cropMode = editorOpen && activeTab === `rotate` && !readOnly;
    // The crop "becomes the image" (the full final render is baked into the
    // canvas) once committed — i.e. everywhere EXCEPT while editing the crop
    // (rotate tab) or censoring (which needs the full image for full-image-space
    // censor coords). The bake includes the straighten AND any crop rotation, so
    // it is WYSIWYG with publish in all cases (#110/#120).
    const cropCommitted =
        !!edits.crop &&
        !(isFullCrop(edits.crop) && !edits.crop.rotation_deg) &&
        !cropMode &&
        !censorArmed &&
        !spotArmed;

    // Reset zoom/pan when switching images so each opens at fit-scale.
    useEffect(() => {
        setZoom(1);
        setPanX(0);
        setPanY(0);
    }, [source]);

    // -----------------------------------------------------------------------
    // Canvas / image data
    // -----------------------------------------------------------------------

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const sourceImageData = useRef<ImageData | null>(null);
    // Cache of the "pre-censor" image (source + tonal + curves), keyed on the inputs
    // that affect it. A censor move/resize/rotate only changes pendingRegion, so the
    // expensive tonal/curves pass is reused from cache and only the (cheap) censor +
    // brush are re-applied each frame — keeps the live update (#143) smooth.
    const preCensorCacheRef = useRef<{ key: string; data: ImageData } | null>(null);
    // Reused scratch buffer for the per-frame censor/brush/heal compositing, so a
    // live drag does not heap-allocate a full-resolution ImageData every frame
    // (~96 MB/frame on a 24 MP image). Reallocated only when the image size changes.
    const workingRef = useRef<ImageData | null>(null);
    // Display-resolution copy of the source that the per-frame redraw actually bakes
    // (see `derivePreviewSource`). Rebuilt when the source changes or the zoom tier
    // crosses into a sharper band; `previewEdgeRef` records the long-edge it was built
    // for so the redraw knows when to rebuild. Export is unaffected (it uses the
    // full-resolution source directly), so this only changes on-screen sample count.
    const previewSourceRef = useRef<ImageData | null>(null);
    const previewEdgeRef = useRef<number>(0);
    const [histogram, setHistogram] = useState<ColorCurvesHistogram | null>(null);
    const [imgDimensions, setImgDimensions] = useState<{ width: number; height: number } | null>(null);
    // The canvas' fitted DISPLAY size (base zoom) = the largest box of the image's
    // aspect that fits INSIDE the viewer area (contain). CSS `max-h-full` can't do
    // this here because the transform wrapper hugs the canvas and has no definite
    // height, so a % max never resolves — a PORTRAIT image then overflows the frame
    // (#179). We compute the fit in JS from the area size + image aspect and set the
    // canvas' explicit px size; the wrapper keeps hugging it (overlays stay in image
    // space) and the zoom/fill transform scales it from there.
    const [fitDims, setFitDims] = useState<{ w: number; h: number } | null>(null);
    const areaNodeRef = useRef<HTMLDivElement | null>(null);

    // Whether the off-main-thread wasm worker is ready. Rendering in the worker is what
    // keeps the UI smooth for EVERY edit: the main thread only posts the edits and draws
    // the finished frame — it never runs the pixel pass, so sliders / drags / pan stay
    // 60 fps while the baked preview simply lags a touch behind. Until ready (and if the
    // worker fails to load) the per-frame preview + export fall back to the JS path.
    const [workerReady, setWorkerReady] = useState(isEditEngineWorkerReady());
    // The preview source currently cached in the worker (uploaded once per change, not
    // per frame), so a fast drag posts only the tiny edits JSON.
    const workerSourceRef = useRef<HTMLImageElement | HTMLCanvasElement | ImageData | null>(null);
    // The token identifying THIS instance's upload in the shared, single-source worker. A
    // second editor overwrites the worker's pixels, so we render/export from the worker only
    // while our token is still the current one — otherwise we'd draw (and worse, EXPORT) over
    // another instance's pixels (#237). Falls back to the JS path when stale/null.
    const workerSourceTokenRef = useRef<number | null>(null);
    useEffect(() => {
        let cancelled = false;
        // Register as a live instance so the shared worker (and its full-res ~170 MB pixel
        // cache) is released when the LAST editor unmounts, instead of leaking for the rest
        // of the page's lifetime (#244).
        acquireEditEngine();
        initEditEngineWorker()
            .then(() => {
                if (!cancelled) setWorkerReady(true);
            })
            .catch((error: unknown) => {
                console.warn(`edit-engine worker unavailable, using JS fallback`, error);
            });
        return () => {
            cancelled = true;
            releaseEditEngine();
        };
    }, []);

    // Selected censor layer + its live (uncommitted) geometry during a transform
    // drag. Declared HERE — above the canvas redraw — so the redraw can bake the
    // censor at its LIVE position while moving/rotating, not only on release (#143).
    const [selectedRegionIdx, setSelectedRegionIdx] = useState<number | null>(null);
    const [pendingRegion, setPendingRegion] = useState<{ idx: number; region: CensorRegion } | null>(null);

    // Extract the source pixels into ImageData on the MAIN thread (drawImage + getImageData).
    // This is the EXPENSIVE 42 MP path, so it is NOT run on open — only as a fallback when
    // the worker is unavailable, and lazily via `ensureSourceImageData` for the few features
    // that need the full pixels on the main thread (auto-straighten).
    const extractSourceImageData = useCallback((): ImageData | null => {
        if (typeof ImageData !== `undefined` && source instanceof ImageData) return source;
        let w = 0;
        let h = 0;
        if (typeof HTMLCanvasElement !== `undefined` && source instanceof HTMLCanvasElement) {
            w = source.width;
            h = source.height;
        } else {
            const img = source as HTMLImageElement;
            w = img.naturalWidth || img.width;
            h = img.naturalHeight || img.height;
        }
        if (w === 0 || h === 0) return null;
        const offscreen = document.createElement(`canvas`);
        offscreen.width = w;
        offscreen.height = h;
        // willReadFrequently keeps this canvas software-rasterised so the getImageData()
        // below is a CPU read, not a slow GPU→CPU readback.
        const ctx = offscreen.getContext(`2d`, { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(source as CanvasImageSource, 0, 0);
        return ctx.getImageData(0, 0, w, h);
    }, [source]);

    // The full-res source ImageData on the MAIN thread, extracted LAZILY on first need
    // (auto-straighten / JS-fallback export) and cached — never on open, where the worker
    // decodes it off the main thread instead.
    const ensureSourceImageData = useCallback((): ImageData | null => {
        if (sourceImageData.current) return sourceImageData.current;
        const data = extractSourceImageData();
        if (data) sourceImageData.current = data;
        return data;
    }, [extractSourceImageData]);

    // Decode the `source` prop whenever it changes. The component is OFFLINE — it never
    // fetches; the consumer hands it a decoded image. When the wasm worker is available the
    // pixels are decoded + histogrammed OFF the main thread (`createImageBitmap` → worker),
    // so opening a 42 MP photo never freezes the cursor; otherwise we fall back to a
    // main-thread decode. An <img> that has not finished decoding is awaited via `load`.
    useEffect(() => {
        let cancelled = false;
        sourceImageData.current = null;
        previewSourceRef.current = null;
        previewEdgeRef.current = 0;
        workerSourceRef.current = null;
        workerSourceTokenRef.current = null;
        preCensorCacheRef.current = null;
        setHistogram(null);
        setImgDimensions(null);
        // Force the next decoded tier to commit immediately rather than debounce (#240):
        // a source switch would otherwise hold the previous source's committed edge, or —
        // on first mount — sit at 0 and render a 1×1 preview during the debounce window.
        setCommittedPreviewEdge(0);

        const hasDims = (): boolean => {
            if (typeof ImageData !== `undefined` && source instanceof ImageData) return true;
            if (typeof HTMLCanvasElement !== `undefined` && source instanceof HTMLCanvasElement) {
                return source.width > 0 && source.height > 0;
            }
            const img = source as HTMLImageElement;
            return (img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0;
        };

        const applyMainThread = () => {
            const data = extractSourceImageData();
            if (cancelled || !data) return;
            sourceImageData.current = data;
            setHistogram(computeColorCurvesHistogram(data));
            setImgDimensions({ width: data.width, height: data.height });
        };

        const decode = () => {
            if (isEditEngineSupported()) {
                setSourceFromElement(source)
                    .then((info) => {
                        if (cancelled) return;
                        workerSourceRef.current = source; // the worker holds this source
                        workerSourceTokenRef.current = info.token; // …under this token (#237)
                        setHistogram(info.histogram);
                        setImgDimensions({ width: info.width, height: info.height });
                    })
                    .catch(() => applyMainThread());
            } else {
                applyMainThread();
            }
        };

        if (hasDims()) {
            decode();
        } else if (!(typeof ImageData !== `undefined` && source instanceof ImageData)) {
            const img = source as HTMLImageElement;
            const onload = () => decode();
            img.addEventListener(`load`, onload, { once: true });
            return () => {
                cancelled = true;
                img.removeEventListener(`load`, onload);
            };
        }
        return () => {
            cancelled = true;
        };
    }, [source, extractSourceImageData]);

    // The preview long-edge for the current zoom — discrete tiers so it changes only
    // when the user crosses into a sharper zoom band, not on every wheel tick. Drives
    // the redraw's preview rebuild and is a redraw dependency so a tier change repaints.
    const previewEdge = useMemo(
        () =>
            imgDimensions
                ? previewEdgeForZoom(Math.max(imgDimensions.width, imgDimensions.height), zoom)
                : 0,
        [imgDimensions, zoom],
    );

    // Re-deriving the display preview means downscaling the FULL-resolution source —
    // up to ~270 ms on a 42 MP image, on the main thread. Doing that on every zoom-tier
    // crossing froze the cursor mid-zoom. So the resolution the redraw actually bakes at
    // is DEBOUNCED: while zooming, the canvas just CSS-scales the current preview (stays
    // perfectly smooth) and a sharper preview is re-derived only ~250 ms after the zoom
    // settles. Scrubbing/wheel never blocks; the preview just sharpens a beat later.
    const [committedPreviewEdge, setCommittedPreviewEdge] = useState(previewEdge);
    useEffect(() => {
        if (committedPreviewEdge === previewEdge) return;
        // First real tier after a decode / source switch (committed edge still 0): commit
        // IMMEDIATELY. Debouncing here would leave the redraw effect deriving the preview at
        // edge 0 → `scale = 0/longEdge` → a 1×1 render that flashes a blank canvas for the
        // whole 250 ms window on every open (#240). Only genuine zoom-tier crossings — where a
        // valid preview is already on screen and can keep CSS-scaling — get the debounce.
        if (committedPreviewEdge === 0) {
            setCommittedPreviewEdge(previewEdge);
            return;
        }
        const id = setTimeout(() => setCommittedPreviewEdge(previewEdge), 250);
        return () => clearTimeout(id);
    }, [previewEdge, committedPreviewEdge]);

    // Redraw canvas whenever source data or edits change. rAF-throttled: a fast
    // censor drag fires pointermoves faster than the screen refreshes, and each
    // re-bake (clone + censor/blur + putImageData) is heavy on a big image; the
    // throttle coalesces them to at most ONE redraw per frame so live censoring
    // stays smooth (#166). Each deps change cancels the previous frame and queues
    // the latest, so only the most recent state is ever drawn.
    useEffect(() => {
        const raf = requestAnimationFrame(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext(`2d`);
        // `imgDimensions` is set only once the source is decoded (off-thread in the worker,
        // or on the main thread in the fallback) — until then there is nothing to draw.
        if (!canvas || !ctx || !imgDimensions) return;

        // ── wasm engine path (Phase 3) ─────────────────────────────────────────────
        // Render the SAME Rust `apply_edits` the server publish bake uses, entirely in
        // the browser (no backend), so the on-screen preview and the exported/published
        // master cannot drift. The live editing view shows the FULL image — straighten
        // is a CSS transform on the wrapper and crop is an overlay — so rotation + crop
        // are excluded here and baked only for the committed-crop view, matching the JS
        // path exactly. Any engine error falls through to the JS path below.
        if (
            workerReady &&
            isEditEngineWorkerReady() &&
            workerSourceRef.current === source &&
            isEditEngineSourceCurrent(workerSourceTokenRef.current)
        ) {
            // The worker already holds this source (uploaded off the main thread in the
            // decode effect) and downscales it to `committedPreviewEdge` itself — so the
            // main thread never touches the 42 MP pixels here. A fast drag posts only the
            // tiny edits JSON.
            const liveHeal = [...(edits.heal_spots ?? [])];
            if (pendingSpot) liveHeal.push(pendingSpot);
            const baseRegions = edits.censor_regions ?? [];
            const liveRegions = pendingRegion
                ? baseRegions.map((r, i) => (i === pendingRegion.idx ? pendingRegion.region : r))
                : baseRegions;
            const liveBrush = [...(edits.brush_strokes ?? [])];
            if (pendingStroke) liveBrush.push(pendingStroke);
            const baked = Boolean(cropCommitted && edits.crop);
            const editsForEngine: ImageEdits = {
                exposure: edits.exposure,
                contrast: edits.contrast,
                saturation: edits.saturation,
                curves: edits.curves,
                heal_spots: liveHeal,
                censor_regions: liveRegions,
                brush_strokes: liveBrush,
                rotation_deg: baked ? edits.rotation_deg : null,
                crop: baked ? edits.crop : null,
            };
            // Render OFF the main thread; draw when the (coalesced) result arrives — the
            // UI never blocks on the pixel pass. The view-only dust-reveal high-pass runs
            // in the WORKER too (#239) — passing `reveal` keeps the multi-pass filter off
            // the main thread instead of running it per frame on the finished preview.
            const revealDust = visualizeSpots && spotArmed;
            renderPreview(
                editsForEngine,
                committedPreviewEdge,
                (rendered) => {
                    const target = canvasRef.current;
                    const targetCtx = target?.getContext(`2d`);
                    if (!target || !targetCtx) return;
                    // Only resize when the dimensions actually change — assigning canvas.width
                    // every frame resets the backing store and forces a layout/composite of the
                    // CSS-transformed canvas (jank). Unchanged dims → just blit.
                    if (target.width !== rendered.width || target.height !== rendered.height) {
                        target.width = rendered.width;
                        target.height = rendered.height;
                    }
                    targetCtx.putImageData(rendered, 0, 0);
                },
                revealDust ? visualizeAmount : null,
            );
            return;
        }

        // ── JS fallback (worker unavailable) ───────────────────────────────────────
        // Extract the source on the main thread (lazily, cached) and derive the display
        // preview here. Only runs when the wasm worker could not be used.
        const full = ensureSourceImageData();
        if (!full) return;
        if (!previewSourceRef.current || previewEdgeRef.current !== committedPreviewEdge) {
            previewSourceRef.current = derivePreviewSource(full, committedPreviewEdge);
            previewEdgeRef.current = committedPreviewEdge;
            preCensorCacheRef.current = null; // preview dims changed → tonal cache invalid
        }
        const src = previewSourceRef.current;
        if (!src) return;

        // COMMITTED crop view → bake the WHOLE final render (straighten → tonal →
        // curves → censor → brush → oriented crop) via the canonical client
        // renderer, so the cropped frame truly BECOMES the image regardless of any
        // straighten or crop rotation (#110/#120). The wrapper drops its CSS
        // rotation for this view since rotation is baked in.
        if (cropCommitted && edits.crop) {
            const finalCanvas = renderEditedCanvas(src, {
                ...edits,
                curves: edits.curves ? curvesFromArrays(edits.curves) : null,
            });
            canvas.width = finalCanvas.width;
            canvas.height = finalCanvas.height;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(finalCanvas, 0, 0);
            return;
        }

        // LIVE editing path — work on full-image ImageData; the straighten is a CSS
        // transform on the wrapper, and the censor/crop overlays map to full-image
        // coordinates.
        //
        // Steps 2-3 (exposure/contrast/saturation + curves) produce the "pre-censor"
        // image. They depend ONLY on the tonal edits, so we cache the result keyed on
        // those: a censor drag (which changes pendingRegion, NOT tonal) reuses the
        // cache and skips the per-pixel tonal pass every frame — keeping #143 smooth.
        const baseKey = JSON.stringify({
            e: edits.exposure ?? 0,
            c: edits.contrast ?? 0,
            s: edits.saturation ?? 0,
            cv: edits.curves ?? null,
            w: src.width,
            h: src.height,
        });
        let base = preCensorCacheRef.current;
        if (!base || base.key !== baseKey) {
            const pre = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
            applyAdjustmentsToImageData(
                pre,
                edits.exposure ?? 0,
                edits.contrast ?? 0,
                edits.saturation ?? 0,
            );
            if (edits.curves) {
                applyColorCurvesToImageData(pre, curvesFromArrays(edits.curves));
            }
            base = { key: baseKey, data: pre };
            preCensorCacheRef.current = base;
        }
        // Copy the cached pre-censor image into a REUSED scratch buffer so the
        // censor/brush passes below never mutate the cache — and we don't allocate a
        // fresh full-res ImageData on every drag frame (#143). The buffer is only
        // reallocated when the image dimensions change.
        let working = workingRef.current;
        if (!working || working.width !== base.data.width || working.height !== base.data.height) {
            working = new ImageData(
                new Uint8ClampedArray(base.data.data),
                base.data.width,
                base.data.height,
            );
            workingRef.current = working;
        } else {
            working.data.set(base.data.data);
        }

        // Step 4: censor regions + feathered brush strokes — mirroring the Rust
        // publish render so the canvas preview is WYSIWYG (#118/#106). The censor
        // is baked at its LIVE position (the in-progress move/resize/rotate of the
        // selected layer overrides its stored entry) so the black/blur tracks the
        // drag in real time, not only on release (#143). The live in-progress brush
        // stroke is likewise rendered on top until pointer-up commits it.
        // Heal / spot removal is a RETOUCH applied before censoring (mirrors the
        // Rust render order, #157). The live in-progress spot is rendered on top
        // until pointer-up commits it.
        const baseHealSpots = edits.heal_spots ?? [];
        const liveHealSpots = pendingSpotEdit
            ? baseHealSpots.map((s, i) => (i === pendingSpotEdit.idx ? pendingSpotEdit.spot : s))
            : baseHealSpots;
        for (const spot of liveHealSpots) {
            applyHealSpot(working, spot);
        }
        if (pendingSpot) {
            applyHealSpot(working, pendingSpot);
        }

        const baseRegions = edits.censor_regions ?? [];
        const liveRegions = pendingRegion
            ? baseRegions.map((r, i) => (i === pendingRegion.idx ? pendingRegion.region : r))
            : baseRegions;
        for (const region of liveRegions) {
            applyCensorRegion(working, region);
        }
        for (const stroke of edits.brush_strokes ?? []) {
            applyBrushStroke(working, stroke);
        }
        if (pendingStroke) {
            applyBrushStroke(working, pendingStroke);
        }

        // VIEW-ONLY: reveal faint dust spots while the visualize toggle is on (#157).
        // Applied last and never committed — it only changes what's on screen.
        if (visualizeSpots && spotArmed) {
            revealSpotsHighPass(working, visualizeAmount);
        }

        canvas.width = src.width;
        canvas.height = src.height;
        ctx.putImageData(working, 0, 0);
        });
        return () => cancelAnimationFrame(raf);
    }, [edits, source, imgDimensions, committedPreviewEdge, cropCommitted, pendingStroke, pendingRegion, pendingSpot, pendingSpotEdit, visualizeSpots, visualizeAmount, spotArmed, workerReady, ensureSourceImageData]);

    // Persistence + undo/redo are the PARENT's responsibility: every change is
    // emitted through `onEditsChange` (via `setEdits` above). The component keeps
    // no persist/undo machinery of its own — that is what makes it portable.

    // -----------------------------------------------------------------------
    // Edit helpers
    // -----------------------------------------------------------------------

    const updateEdits = useCallback((patch: Partial<ImageEdits>) => {
        setEdits((prev) => ({ ...prev, ...patch }));
    }, [setEdits]);

    // -----------------------------------------------------------------------
    // Rotation / straighten (#89)
    // -----------------------------------------------------------------------

    // Set the straighten angle and the matching auto-crop. The Rust pipeline
    // rotates about centre filling the exposed corners with BLACK, so a level
    // image needs a centred crop (the largest same-aspect rect that fits the
    // rotated frame) to hide those wedges — exactly Lightroom's straighten.
    // Tracks the auto cover-crop this component last generated for a rotation, so the
    // straighten tool can tell its OWN auto crop (safe to replace) from a crop the user
    // drew by hand (must be preserved, never wiped — #248).
    const autoCropRef = useRef<CropRect | null>(null);
    const setRotation = useCallback(
        (deg: number) => {
            let coverRect: CropRect | null = null;
            if (deg && imgDimensions) {
                const inv = 1 / coverScaleForRotation(imgDimensions.width, imgDimensions.height, deg);
                const off = (1 - inv) / 2;
                coverRect = { x: off, y: off, w: inv, h: inv };
            }
            const { crop, autoCrop } = resolveRotationCrop({
                prevCrop: editsRef.current.crop,
                lastAutoCrop: autoCropRef.current,
                deg,
                coverRect,
            });
            autoCropRef.current = autoCrop;
            updateEdits({ rotation_deg: deg || undefined, crop });
        },
        [imgDimensions, updateEdits],
    );

    // Lightroom "Auto" — detect the dominant tilt and level it.
    const autoStraighten = useCallback(() => {
        const src = ensureSourceImageData();
        if (!src) return;
        setRotation(computeAutoStraightenAngle(src));
    }, [ensureSourceImageData, setRotation]);

    // The cover scale that hides the black corners in the live preview, matching
    // the stored crop so the canvas stays WYSIWYG with the published master.
    const rotationFillScale = imgDimensions
        ? coverScaleForRotation(imgDimensions.width, imgDimensions.height, edits.rotation_deg ?? 0)
        : 1;

    const handleCurvesChange = useCallback((cv: ColorCurvesValue) => {
        updateEdits({ curves: curvesToArrays(cv) });
    }, [updateEdits]);

    const curvesValue = useMemo(
        () => curvesFromArrays(edits.curves),
        [edits.curves],
    );

    const curvesStrings = useMemo(() => buildCurvesStrings(t.imageEdit), [t.imageEdit]);

    const resetEdits = useCallback(() => {
        setEdits({});
    }, [setEdits]);

    // Export the fully-edited image, rendered entirely client-side (#107). When the
    // consumer passes `onExport` it receives the finished Blob (e.g. to upload);
    // otherwise the image is downloaded in-browser. The output is identical to the
    // published master (same edit order).
    //
    // Rendering the full-resolution master takes seconds on a 42 MP image, so the button
    // shows a busy state and rejects re-entry while a render is in flight (#257): the ref
    // gates concurrent triggers synchronously (no stale-closure race), the state drives the
    // spinner. Failures are never swallowed — surfaced via `onError` if wired, otherwise
    // logged as a floor so a consumer that omitted `onError` still sees them.
    const [exporting, setExporting] = useState(false);
    const exportingRef = useRef(false);
    const exportImage = useCallback(async () => {
        if (exportingRef.current) return;
        exportingRef.current = true;
        setExporting(true);
        const ext = exportMime === `image/jpeg` ? `jpg` : exportMime === `image/webp` ? `webp` : `png`;
        try {
            // Prefer the wasm engine — the SAME Rust `apply_edits` as the server publish
            // bake, run entirely client-side (no backend) and OFF the main thread from the
            // worker's cached full-res source (no 42 MP work on the main thread). Fall back
            // to the JS canvas renderer only if the worker could not load.
            await initEditEngineWorker().catch(() => undefined);
            if (
                isEditEngineWorkerReady() &&
                workerSourceRef.current === source &&
                isEditEngineSourceCurrent(workerSourceTokenRef.current)
            ) {
                const blob = await renderEditedBlobFromWorkerSource(edits, exportMime, exportQuality);
                if (onExport) {
                    onExport(blob, exportMime);
                } else {
                    const url = URL.createObjectURL(blob);
                    const anchor = document.createElement(`a`);
                    anchor.href = url;
                    anchor.download = `image-edited.${ext}`;
                    document.body.appendChild(anchor);
                    anchor.click();
                    anchor.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 10_000);
                }
                return;
            }
            const src = ensureSourceImageData();
            if (!src) throw new Error(`No decoded image data available to export`);
            const mowsEdits = { ...edits, curves: edits.curves ? curvesFromArrays(edits.curves) : null };
            if (onExport) {
                const canvas = renderEditedCanvas(src, mowsEdits);
                const blob = await new Promise<Blob | null>((resolve) =>
                    canvas.toBlob((b) => resolve(b), exportMime, exportQuality),
                );
                if (blob) onExport(blob, exportMime);
            } else {
                await downloadEditedImage(src, mowsEdits, `image-edited.${ext}`, exportMime, exportQuality);
            }
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            const full = `${t.imageEdit.exportFailed}: ${msg}`;
            if (onError) {
                onError(full);
            } else {
                console.error(full, e);
            }
        } finally {
            exportingRef.current = false;
            setExporting(false);
        }
    }, [edits, source, onExport, onError, exportMime, exportQuality, ensureSourceImageData, t.imageEdit.exportFailed]);

    // -----------------------------------------------------------------------
    // Censor drawing + editable layers (#94/#101)
    // -----------------------------------------------------------------------

    const [drawingRect, setDrawingRect] = useState<DragRect | null>(null);
    // (`selectedRegionIdx` + `pendingRegion` are declared above the canvas redraw.)
    // The region currently under the pointer (idle hover) → a subtle hover effect
    // and a non-"draw" cursor, so hovering an existing layer reads differently from
    // empty canvas (#144).
    const [hoveredRegionIdx, setHoveredRegionIdx] = useState<number | null>(null);
    // Selected brush stroke (from its list row) — so the Delete key can remove a
    // brush layer too, not just a rectangle (#146). Mutually exclusive with the
    // selected rectangle region.
    const [selectedStrokeIdx, setSelectedStrokeIdx] = useState<number | null>(null);
    // Cursor over the censor overlay — reflects the handle/zone under the pointer.
    const [hoverCursor, setHoverCursor] = useState<string>(`crosshair`);
    // Live rotation angle (degrees) shown while the rotate handle is being dragged.
    const [rotatingAngle, setRotatingAngle] = useState<number | null>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    // Current pointer interaction (null when idle). Kept in a ref so move/up
    // handlers read the latest mode without re-binding listeners (#118).
    const interactionRef = useRef<
        | null
        | {
              mode: `draw` | `transform` | `brush` | `resize`;
              handle?: HandleId;
              idx?: number;
              start?: Pt;
              origBox?: OrientedBox;
              startAngle?: number;
              origRotation?: number;
              /** Alt-drag brush resize (#128): starting radius/feather. */
              startRadius?: number;
              startFeather?: number;
          }
    >(null);
    // The pointerId that currently owns a censor interaction (#241). While set, events from
    // any OTHER pointer (a second finger, a pen entering range) are ignored so they cannot
    // overwrite the interaction or feed a foreign point into the active brush stroke.
    const censorPointerIdRef = useRef<number | null>(null);

    // Clear selection when switching image or leaving the censor tool.
    useEffect(() => {
        setSelectedRegionIdx(null);
        setSelectedStrokeIdx(null);
        setPendingRegion(null);
        setHoveredRegionIdx(null);
        pendingStrokeRef.current = null;
        setPendingStroke(null);
        hideBrushRing();
    }, [source, hideBrushRing]);
    useEffect(() => {
        if (!censorArmed) {
            setSelectedRegionIdx(null);
            setSelectedStrokeIdx(null);
            setPendingRegion(null);
            setHoveredRegionIdx(null);
            setRotatingAngle(null);
            pendingStrokeRef.current = null;
            setPendingStroke(null);
            hideBrushRing();
        }
    }, [censorArmed, hideBrushRing]);
    // The brush footprint ring only belongs to the brush tool (#128).
    useEffect(() => {
        if (censorTool !== `brush`) hideBrushRing();
    }, [censorTool, hideBrushRing]);

    const getCanvasRelativeCoords = useCallback(
        (clientX: number, clientY: number): Pt | null => {
            const overlay = overlayRef.current;
            if (!overlay) return null;
            const rect = overlay.getBoundingClientRect();
            return {
                x: (clientX - rect.left) / rect.width,
                y: (clientY - rect.top) / rect.height,
            };
        },
        [],
    );

    /** Pixel dimensions of the censor overlay — the space transform maths runs in.
     *  Only its ASPECT matters for rotation (zoom scales both axes equally). */
    const getDims = useCallback((): Dims | null => {
        const rect = overlayRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0 || rect.height === 0) return null;
        return { w: rect.width, h: rect.height };
    }, []);

    const handleCensorPointerDown = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (!censorArmed) return;
            // A second finger while one pointer already owns an interaction is ignored (#241).
            if (censorPointerIdRef.current !== null && censorPointerIdRef.current !== e.pointerId) {
                return;
            }
            blurActiveElement();
            const coords = getCanvasRelativeCoords(e.clientX, e.clientY);
            const overlay = overlayRef.current;
            const dims = getDims();
            if (!coords || !overlay || !dims) return;

            // Brush tool (#106/#128/#148): Alt + drag RESIZES the brush instead of
            // painting (horizontal = radius, vertical = feather). On Windows
            // Photoshop this gesture is Alt + RIGHT-drag, so the right button is
            // accepted here too; the overlay's `onContextMenu` swallows the menu so
            // the drag actually resizes. A plain left drag paints; a plain right
            // click is consumed (no paint, no menu).
            if (censorTool === `brush`) {
                if (e.button !== 0 && e.button !== 2) return; // middle = pan (#66)
                e.preventDefault();
                overlay.setPointerCapture(e.pointerId);
                censorPointerIdRef.current = e.pointerId;
                if (e.altKey) {
                    interactionRef.current = {
                        mode: `resize`,
                        start: coords,
                        startRadius: brushRadius,
                        startFeather: brushFeather,
                    };
                    positionBrushRing(coords.x, coords.y, brushRadius, brushFeather, true);
                    return;
                }
                if (e.button !== 0) return; // right-click without Alt → consumed
                interactionRef.current = { mode: `brush`, start: coords };
                // Keep the ring visible while painting (it IS the cursor) (#149).
                positionBrushRing(coords.x, coords.y, brushRadius, brushFeather, false);
                setStroke({
                    points: [[clamp01(coords.x), clamp01(coords.y)]],
                    radius: brushRadius,
                    feather: brushFeather,
                    kind: censorKind,
                    blur_strength: censorKind === `blur` ? blurStrength : undefined,
                });
                return;
            }

            // Rectangle tool: left button only (middle-button drags pan, #66).
            if (e.button !== 0) return;
            e.preventDefault();
            overlay.setPointerCapture(e.pointerId);
            censorPointerIdRef.current = e.pointerId;

            const regions = edits.censor_regions ?? [];

            // 1. Interact with the SELECTED layer's handles / body / rotate band.
            if (selectedRegionIdx != null && regions[selectedRegionIdx]) {
                const box = regionToBox(regions[selectedRegionIdx]);
                const hit = hitTest(box, coords, dims, HIT_OPTS);
                if (hit === `rotate`) {
                    interactionRef.current = {
                        mode: `transform`,
                        handle: `rotate`,
                        idx: selectedRegionIdx,
                        origBox: box,
                        startAngle: angleAround(coords, boxPivot(box), dims),
                        origRotation: box.rotation,
                    };
                    setRotatingAngle(box.rotation);
                    setHoverCursor(handleCursor(box, `rotate`, dims));
                    return;
                }
                if (hit) {
                    interactionRef.current = {
                        mode: `transform`,
                        handle: hit,
                        idx: selectedRegionIdx,
                        origBox: box,
                        start: coords,
                    };
                    setHoverCursor(handleCursor(box, hit, dims));
                    return;
                }
            }
            // 2. Click inside another layer (topmost first) → select + move.
            for (let i = regions.length - 1; i >= 0; i--) {
                const box = regionToBox(regions[i]);
                if (hitTest(box, coords, dims, BODY_ONLY_OPTS) === `body`) {
                    setSelectedRegionIdx(i);
                    interactionRef.current = {
                        mode: `transform`,
                        handle: `body`,
                        idx: i,
                        origBox: box,
                        start: coords,
                    };
                    setHoverCursor(`move`);
                    return;
                }
            }
            // 3. Empty space → draw a new rectangle.
            setSelectedRegionIdx(null);
            const start = { x: clamp01(coords.x), y: clamp01(coords.y) };
            interactionRef.current = { mode: `draw`, start };
            setDrawingRect({ x: start.x, y: start.y, w: 0, h: 0 });
        },
        [
            censorArmed,
            getCanvasRelativeCoords,
            getDims,
            edits.censor_regions,
            selectedRegionIdx,
            censorTool,
            brushRadius,
            brushFeather,
            censorKind,
            blurStrength,
            positionBrushRing,
            setStroke,
        ],
    );

    const handleCensorPointerMove = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            // Ignore moves from a non-owning pointer while an interaction is active (#241).
            if (censorPointerIdRef.current !== null && censorPointerIdRef.current !== e.pointerId) {
                return;
            }
            const raw = getCanvasRelativeCoords(e.clientX, e.clientY);
            const dims = getDims();
            if (!raw || !dims) return;
            const it = interactionRef.current;
            const regions = edits.censor_regions ?? [];

            // Alt-drag brush resize (#128/#148): horizontal = radius, vertical =
            // feather. The ring stays anchored at the gesture's start point and
            // grows/shrinks live (imperative → no lag, #149).
            if (it?.mode === `resize` && it.start) {
                const dx = raw.x - it.start.x; // normalised image-space deltas
                const dy = raw.y - it.start.y;
                const nextRadius = Math.max(0.01, Math.min(0.25, (it.startRadius ?? brushRadius) + dx * 0.4));
                const nextFeather = Math.max(0, Math.min(1, (it.startFeather ?? brushFeather) - dy * 1.5));
                setBrushRadius(nextRadius);
                setBrushFeather(nextFeather);
                positionBrushRing(it.start.x, it.start.y, nextRadius, nextFeather, true);
                return;
            }

            // Brush stroke in progress → append the point (#106) and keep the ring
            // tracking the cursor exactly (#149).
            if (it?.mode === `brush`) {
                positionBrushRing(raw.x, raw.y, brushRadius, brushFeather, false);
                const prev = pendingStrokeRef.current;
                if (prev) {
                    setStroke({
                        ...prev,
                        points: [...prev.points, [clamp01(raw.x), clamp01(raw.y)]],
                    });
                }
                return;
            }

            // Idle hover → reflect the handle/zone under the pointer in the cursor.
            if (!it) {
                // Brush tool: the OS cursor is hidden (`none`) and replaced by the
                // brush ring, which we position imperatively for zero-lag tracking
                // (#149). The ring's centre is the cursor, so no centre dot is drawn.
                if (censorTool === `brush`) {
                    positionBrushRing(raw.x, raw.y, brushRadius, brushFeather, false);
                    if (hoverCursor !== `none`) setHoverCursor(`none`);
                    return;
                }
                // Selected layer: reflect its handle / rotate / body zone in the cursor.
                if (selectedRegionIdx != null && regions[selectedRegionIdx]) {
                    const box = regionToBox(regions[selectedRegionIdx]);
                    const hit = hitTest(box, raw, dims, HIT_OPTS);
                    if (hit) {
                        setHoverCursor(handleCursor(box, hit, dims));
                        setHoveredRegionIdx(selectedRegionIdx);
                        return;
                    }
                }
                // Otherwise: hovering the BODY of an existing (non-selected) region →
                // a subtle hover effect + a "move" cursor, NOT the draw-new crosshair
                // (#144). Empty canvas → crosshair to draw a new rectangle.
                let over: number | null = null;
                for (let i = regions.length - 1; i >= 0; i--) {
                    if (hitTest(regionToBox(regions[i]), raw, dims, BODY_ONLY_OPTS) === `body`) {
                        over = i;
                        break;
                    }
                }
                setHoveredRegionIdx(over);
                setHoverCursor(over != null ? `move` : `crosshair`);
                return;
            }

            if (it.mode === `draw` && it.start) {
                setDrawingRect(rectFromPoints(it.start, { x: clamp01(raw.x), y: clamp01(raw.y) }));
                return;
            }
            if (it.mode === `transform` && it.idx != null && it.origBox && regions[it.idx]) {
                const box = it.origBox;
                let next: OrientedBox;
                if (it.handle === `body` && it.start) {
                    next = moveBox(box, raw.x - it.start.x, raw.y - it.start.y);
                } else if (it.handle === `pivot`) {
                    next = movePivot(box, raw, dims);
                } else if (it.handle === `rotate`) {
                    const ang = angleAround(raw, boxPivot(box), dims);
                    next = rotateBox(box, it.startAngle ?? 0, ang, it.origRotation ?? 0, e.shiftKey);
                    setRotatingAngle(next.rotation);
                } else if (it.handle) {
                    next = resizeBox(box, it.handle, raw, dims);
                } else {
                    return;
                }
                setPendingRegion({ idx: it.idx, region: boxToRegion(regions[it.idx], next) });
            }
        },
        [
            getCanvasRelativeCoords,
            getDims,
            edits.censor_regions,
            selectedRegionIdx,
            hoverCursor,
            censorTool,
            brushRadius,
            brushFeather,
            positionBrushRing,
            setStroke,
        ],
    );

    const handleCensorPointerUp = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            // A stray up from a non-owning pointer must not tear down the live interaction (#241).
            if (censorPointerIdRef.current !== null && censorPointerIdRef.current !== e.pointerId) {
                return;
            }
            censorPointerIdRef.current = null;
            const it = interactionRef.current;
            interactionRef.current = null;
            overlayRef.current?.releasePointerCapture?.(e.pointerId);
            setRotatingAngle(null);
            if (!it) return;

            // Alt-drag brush resize finished (#128): radius/feather were updated
            // live; settle the ring back to a plain hover ring at the release point.
            if (it.mode === `resize`) {
                const raw = getCanvasRelativeCoords(e.clientX, e.clientY);
                if (raw) positionBrushRing(raw.x, raw.y, brushRadius, brushFeather, false);
                return;
            }

            // Commit the finished brush stroke to the edits (#106). Read from the
            // ref (not a setState updater) so it commits exactly once.
            if (it.mode === `brush`) {
                const stroke = pendingStrokeRef.current;
                if (stroke && stroke.points.length > 0) {
                    setEdits((prev) => ({
                        ...prev,
                        brush_strokes: [...(prev.brush_strokes ?? []), stroke],
                    }));
                }
                setStroke(null);
                return;
            }

            if (it.mode === `draw` && it.start) {
                const raw = getCanvasRelativeCoords(e.clientX, e.clientY);
                setDrawingRect(null);
                if (!raw) return;
                const r = rectFromPoints(it.start, { x: clamp01(raw.x), y: clamp01(raw.y) });
                if (r.w < 0.005 || r.h < 0.005) return; // ignore tiny accidental clicks
                const newRegion: CensorRegion = {
                    x: r.x,
                    y: r.y,
                    w: r.w,
                    h: r.h,
                    kind: censorKind,
                    blur_strength: censorKind === `blur` ? blurStrength : undefined,
                };
                const newIdx = edits.censor_regions?.length ?? 0;
                setEdits((prev) => ({
                    ...prev,
                    censor_regions: [...(prev.censor_regions ?? []), newRegion],
                }));
                setSelectedRegionIdx(newIdx); // select the freshly drawn layer
                return;
            }
            // Commit the live transform geometry to the edits.
            setPendingRegion((pend) => {
                if (pend) {
                    setEdits((prev) => {
                        const regions = [...(prev.censor_regions ?? [])];
                        if (regions[pend.idx]) regions[pend.idx] = pend.region;
                        return { ...prev, censor_regions: regions };
                    });
                }
                return null;
            });
        },
        [
            censorKind,
            getCanvasRelativeCoords,
            edits.censor_regions,
            blurStrength,
            positionBrushRing,
            brushRadius,
            brushFeather,
            setEdits,
            setStroke,
        ],
    );

    // Pointer takeover (touch gesture, pen leaving range) ABORTS the censor interaction —
    // no commit — instead of leaving `interactionRef` set so the next hover move keeps
    // transforming with no button held, and drops the uncommitted brush stroke (#241).
    const handleCensorPointerCancel = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            // Nothing active (e.g. lostpointercapture firing right after a normal up) → no-op.
            if (censorPointerIdRef.current === null) return;
            if (censorPointerIdRef.current !== e.pointerId) return;
            censorPointerIdRef.current = null;
            interactionRef.current = null;
            overlayRef.current?.releasePointerCapture?.(e.pointerId);
            setRotatingAngle(null);
            setDrawingRect(null);
            setPendingRegion(null);
            setStroke(null);
        },
        [setStroke],
    );

    const removeBrushStroke = useCallback((idx: number) => {
        setEdits((prev) => ({
            ...prev,
            brush_strokes: (prev.brush_strokes ?? []).filter((_, i) => i !== idx),
        }));
        setSelectedStrokeIdx((sel) =>
            sel === idx ? null : sel != null && sel > idx ? sel - 1 : sel,
        );
    }, [setEdits]);

    // Flip an already-drawn brush stroke between black and blur after the fact (#168).
    const toggleStrokeKind = useCallback(
        (idx: number) => {
            setEdits((prev) => {
                const strokes = [...(prev.brush_strokes ?? [])];
                const s = strokes[idx];
                if (!s) return prev;
                const nextKind = s.kind === `blur` ? `black` : `blur`;
                strokes[idx] = {
                    ...s,
                    kind: nextKind,
                    blur_strength: nextKind === `blur` ? s.blur_strength ?? blurStrength : undefined,
                };
                return { ...prev, brush_strokes: strokes };
            });
        },
        [blurStrength, setEdits],
    );

    // ── Spot removal / heal interaction (#157) ─────────────────────────────────
    // Auto-pick a clean source patch offset from the target: ~3× the radius to one
    // side, flipped to stay inside the image. The user can then drag to refine it.
    const autoSpotSource = useCallback(
        (target: [number, number], radius: number): [number, number] => {
            const dx = radius * 3;
            let sx = target[0] + dx;
            if (sx + radius > 1) sx = target[0] - dx;
            let sy = target[1];
            if (sx - radius < 0 && sx + radius > 1) {
                // Too wide to fit horizontally → offset vertically instead.
                sx = target[0];
                sy = target[1] + dx;
                if (sy + radius > 1) sy = target[1] - dx;
            }
            return [clamp01(sx), clamp01(sy)];
        },
        [],
    );

    // Auto-detect dust / lens spots and add them as heal patches (#157). Detection runs
    // OFF the main thread in the worker; only spots not already covered are added, each
    // with an auto-picked clean source.
    const [detectingSpots, setDetectingSpots] = useState(false);
    const autoDetectSpots = useCallback(async () => {
        if (detectingSpots) return;
        setDetectingSpots(true);
        try {
            await initEditEngineWorker().catch(() => undefined);
            if (
                !isEditEngineWorkerReady() ||
                workerSourceRef.current !== source ||
                !isEditEngineSourceCurrent(workerSourceTokenRef.current)
            ) {
                onError?.(t.imageEdit.spotDetectFailed);
                return;
            }
            const detected = await detectSpots();
            setEdits((prev) => {
                const existing = prev.heal_spots ?? [];
                const additions: HealSpot[] = detected
                    .filter(
                        (s) =>
                            !existing.some(
                                (h) =>
                                    Math.hypot(h.target[0] - s.x, h.target[1] - s.y) < h.radius + s.radius,
                            ),
                    )
                    .map((s) => {
                        const target: [number, number] = [s.x, s.y];
                        return {
                            target,
                            source: autoSpotSource(target, s.radius),
                            radius: s.radius,
                            feather: 0.4,
                            kind: `heal`,
                        };
                    });
                return additions.length ? { ...prev, heal_spots: [...existing, ...additions] } : prev;
            });
        } catch {
            onError?.(t.imageEdit.spotDetectFailed);
        } finally {
            setDetectingSpots(false);
        }
    }, [detectingSpots, source, autoSpotSource, setEdits, onError, t.imageEdit.spotDetectFailed]);

    const spotDraggingRef = useRef(false);
    // Start point of the spot gesture + whether it has become a deliberate SOURCE drag.
    // A plain click keeps the auto-picked source (so heal works immediately); only a drag
    // past a small threshold overrides it with the cursor — click jitter never wipes the
    // auto-source (which is why it used to look like "no auto-source, pick it yourself").
    const spotDownRef = useRef<{ x: number; y: number } | null>(null);
    const spotMovedRef = useRef(false);
    // Alt + drag brush-resize on the SPOT tool (Photoshop: horizontal = size, vertical =
    // hardness/feather). Mirrors the censor brush; works with right-click (ctx menu is
    // suppressed on the overlay).
    const spotResizeRef = useRef<{ start: { x: number; y: number }; startRadius: number; startFeather: number } | null>(null);
    // Reposition an EXISTING committed spot: grab its TARGET ring or its SOURCE (pick-location)
    // ring and drag — each moves independently. Hovering a ring shows a hand cursor.
    const spotEditRef = useRef<{ idx: number; part: `target` | `source` } | null>(null);
    // The pointerId that owns the current spot gesture (#241); a second finger is ignored.
    const spotPointerIdRef = useRef<number | null>(null);
    const spotCursorRef = useRef<`none` | `grab` | `grabbing`>(`none`);
    const [spotCursor, setSpotCursorState] = useState<`none` | `grab` | `grabbing`>(`none`);
    const setSpotCursor = useCallback((c: `none` | `grab` | `grabbing`) => {
        if (spotCursorRef.current !== c) {
            spotCursorRef.current = c;
            setSpotCursorState(c);
        }
    }, []);
    /** Topmost committed spot whose target or source ring is under `coords` (grab tolerance). */
    const hitSpotHandle = useCallback(
        (coords: { x: number; y: number }): { idx: number; part: `target` | `source` } | null => {
            const dims = getDims();
            if (!dims) return null;
            const spots = edits.heal_spots ?? [];
            const grabPx = 12;
            for (let idx = spots.length - 1; idx >= 0; idx--) {
                const s = spots[idx]!;
                const rPx = Math.max(s.radius * dims.w, grabPx);
                if (Math.hypot((coords.x - s.target[0]!) * dims.w, (coords.y - s.target[1]!) * dims.h) <= rPx)
                    return { idx, part: `target` };
                if (Math.hypot((coords.x - s.source[0]!) * dims.w, (coords.y - s.source[1]!) * dims.h) <= rPx)
                    return { idx, part: `source` };
            }
            return null;
        },
        [getDims, edits.heal_spots],
    );

    const handleSpotPointerDown = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (!spotArmed) return;
            // Ignore a second finger while one pointer already owns a spot gesture (#241).
            if (spotPointerIdRef.current !== null && spotPointerIdRef.current !== e.pointerId) return;
            const coords = getCanvasRelativeCoords(e.clientX, e.clientY);
            const overlay = overlayRef.current;
            if (!coords || !overlay) return;
            // Alt + drag = resize the brush (size horizontally, hardness vertically).
            if (e.altKey) {
                e.preventDefault();
                overlay.setPointerCapture(e.pointerId);
                spotPointerIdRef.current = e.pointerId;
                spotResizeRef.current = {
                    start: { x: coords.x, y: coords.y },
                    startRadius: spotRadius,
                    startFeather: spotFeather,
                };
                positionBrushRing(coords.x, coords.y, spotRadius, spotFeather, true);
                return;
            }
            // Grab an existing spot's TARGET or SOURCE ring → reposition that ring (don't
            // place a new spot). Each ring moves independently.
            if (e.button === 0) {
                const handle = hitSpotHandle(coords);
                if (handle) {
                    e.preventDefault();
                    overlay.setPointerCapture(e.pointerId);
                    spotPointerIdRef.current = e.pointerId;
                    spotEditRef.current = handle;
                    setSpotCursor(`grabbing`);
                    hideBrushRing();
                    return;
                }
            }
            if (e.button !== 0) return; // right-click without Alt = consumed (no placement)
            e.preventDefault();
            overlay.setPointerCapture(e.pointerId);
            spotPointerIdRef.current = e.pointerId;
            const target: [number, number] = [clamp01(coords.x), clamp01(coords.y)];
            spotDraggingRef.current = true;
            spotDownRef.current = { x: coords.x, y: coords.y };
            spotMovedRef.current = false;
            setSpot({
                target,
                source: autoSpotSource(target, spotRadius),
                radius: spotRadius,
                feather: spotFeather,
                kind: spotKind,
            });
            positionBrushRing(coords.x, coords.y, spotRadius, spotFeather, false);
        },
        [spotArmed, getCanvasRelativeCoords, autoSpotSource, spotRadius, spotFeather, spotKind, positionBrushRing, setSpot, hitSpotHandle, setSpotCursor, hideBrushRing],
    );

    const handleSpotPointerMove = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (!spotArmed) return;
            // Ignore moves from a non-owning pointer while a gesture is active (#241).
            if (spotPointerIdRef.current !== null && spotPointerIdRef.current !== e.pointerId) return;
            const coords = getCanvasRelativeCoords(e.clientX, e.clientY);
            if (!coords) return;
            const resize = spotResizeRef.current;
            if (resize) {
                const dx = coords.x - resize.start.x;
                const dy = coords.y - resize.start.y;
                const nextRadius = Math.max(0.004, Math.min(0.12, resize.startRadius + dx * 0.4));
                const nextFeather = Math.max(0, Math.min(1, resize.startFeather - dy * 1.5));
                setSpotRadius(nextRadius);
                setSpotFeather(nextFeather);
                positionBrushRing(resize.start.x, resize.start.y, nextRadius, nextFeather, true);
                return;
            }
            const edit = spotEditRef.current;
            if (edit) {
                // Move the grabbed ring (target or source) of the committed spot, live — but
                // buffer it locally (#243). The base spot is the last buffered value, or the
                // committed one on the first move. The single commit happens on pointer-up.
                const pos: [number, number] = [clamp01(coords.x), clamp01(coords.y)];
                const base = pendingSpotEditRef.current?.spot ?? (editsRef.current.heal_spots ?? [])[edit.idx];
                if (!base) return;
                const nextSpot = edit.part === `target` ? { ...base, target: pos } : { ...base, source: pos };
                setSpotEditLive({ idx: edit.idx, spot: nextSpot });
                return;
            }
            if (spotDraggingRef.current) {
                // Drag chooses the SOURCE; the target stays where it was placed. Until the
                // pointer moves a meaningful distance from the press point, keep the
                // auto-picked source so a click (with sub-pixel jitter) heals immediately.
                const start = spotDownRef.current;
                const moved =
                    spotMovedRef.current ||
                    (!!start && Math.hypot(coords.x - start.x, coords.y - start.y) > 0.02);
                if (moved) {
                    spotMovedRef.current = true;
                    const cur = pendingSpotRef.current;
                    if (cur) setSpot({ ...cur, source: [clamp01(coords.x), clamp01(coords.y)] });
                }
            } else {
                // Hover: a hand cursor (ring hidden) over an existing spot's ring; otherwise
                // the brush ring is the cursor for placing a new spot.
                const handle = hitSpotHandle(coords);
                if (handle) {
                    setSpotCursor(`grab`);
                    hideBrushRing();
                } else {
                    setSpotCursor(`none`);
                    positionBrushRing(coords.x, coords.y, spotRadius, spotFeather, false);
                }
            }
        },
        [spotArmed, getCanvasRelativeCoords, positionBrushRing, spotRadius, spotFeather, setSpot, setSpotRadius, setSpotFeather, hitSpotHandle, setSpotCursor, hideBrushRing, setSpotEditLive],
    );

    const handleSpotPointerUp = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (!spotArmed) return;
            // A stray up from a non-owning pointer must not end the active gesture (#241).
            if (spotPointerIdRef.current !== null && spotPointerIdRef.current !== e.pointerId) return;
            spotPointerIdRef.current = null;
            const overlay = overlayRef.current;
            if (overlay?.hasPointerCapture(e.pointerId)) overlay.releasePointerCapture(e.pointerId);
            if (spotResizeRef.current) {
                spotResizeRef.current = null; // end of an Alt-resize; nothing to commit
                return;
            }
            if (spotEditRef.current) {
                // End of a ring reposition — commit the buffered position ONCE (#243).
                spotEditRef.current = null;
                setSpotCursor(`grab`);
                const pending = pendingSpotEditRef.current;
                if (pending) {
                    setEdits((prev) => {
                        const list = (prev.heal_spots ?? []).slice();
                        if (!list[pending.idx]) return prev;
                        list[pending.idx] = pending.spot;
                        return { ...prev, heal_spots: list };
                    });
                    setSpotEditLive(null);
                }
                return;
            }
            if (!spotDraggingRef.current) return;
            spotDraggingRef.current = false;
            const spot = pendingSpotRef.current;
            if (spot) {
                setEdits((prev) => ({ ...prev, heal_spots: [...(prev.heal_spots ?? []), spot] }));
            }
            setSpot(null);
        },
        [spotArmed, setSpot, setEdits, setSpotCursor, setSpotEditLive],
    );

    // Pointer takeover ABORTS the spot gesture without committing (#241): drop the ring drag
    // (no setEdits), discard an uncommitted new-spot placement, and end any brush resize.
    const handleSpotPointerCancel = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (spotPointerIdRef.current === null) return;
            if (spotPointerIdRef.current !== e.pointerId) return;
            spotPointerIdRef.current = null;
            overlayRef.current?.releasePointerCapture?.(e.pointerId);
            spotResizeRef.current = null;
            spotEditRef.current = null;
            spotDraggingRef.current = false;
            spotMovedRef.current = false;
            setSpotEditLive(null);
            setSpot(null);
            setSpotCursor(`none`);
            hideBrushRing();
        },
        [setSpot, setSpotEditLive, setSpotCursor, hideBrushRing],
    );

    const removeHealSpot = useCallback((idx: number) => {
        setEdits((prev) => ({
            ...prev,
            heal_spots: (prev.heal_spots ?? []).filter((_, i) => i !== idx),
        }));
    }, [setEdits]);

    // Keyboard path for the spot tool (#249): Enter/Space places a heal spot at the image
    // centre with an auto-picked source patch offset to one side, so the tool is usable
    // without a pointer. The user can then re-drag the source with the pointer if wanted.
    const handleSpotKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLDivElement>) => {
            if (e.key !== `Enter` && e.key !== ` ` && e.code !== `Space`) return;
            // Only the initial keydown places a spot — holding the key would
            // otherwise auto-repeat and stack a pile of spots at the centre.
            if (e.repeat) return;
            e.preventDefault();
            e.stopPropagation();
            const off = Math.min(0.45, spotRadius * 3);
            const spot: HealSpot = {
                target: [0.5, 0.5],
                source: [Math.min(1, 0.5 + off), 0.5],
                radius: spotRadius,
                feather: spotFeather,
                kind: spotKind,
            };
            setEdits((prev) => ({ ...prev, heal_spots: [...(prev.heal_spots ?? []), spot] }));
        },
        [spotRadius, spotFeather, spotKind, setEdits],
    );

    // Flip a committed spot between heal (seamless) and clone after the fact (#157).
    const toggleHealSpotKind = useCallback((idx: number) => {
        setEdits((prev) => {
            const spots = [...(prev.heal_spots ?? [])];
            const s = spots[idx];
            if (!s) return prev;
            spots[idx] = { ...s, kind: s.kind === `clone` ? `heal` : `clone` };
            return { ...prev, heal_spots: spots };
        });
    }, [setEdits]);

    const removeCensorRegion = useCallback((idx: number) => {
        setEdits((prev) => ({
            ...prev,
            censor_regions: (prev.censor_regions ?? []).filter((_, i) => i !== idx),
        }));
        setSelectedRegionIdx((sel) =>
            sel === idx ? null : sel != null && sel > idx ? sel - 1 : sel,
        );
        setPendingRegion(null);
    }, [setEdits]);

    // Select a region from the list (#101) — also surfaces it on the canvas, and
    // clears any selected brush stroke (selection is mutually exclusive, #146).
    const selectRegion = useCallback((idx: number) => {
        setSelectedRegionIdx(idx);
        setSelectedStrokeIdx(null);
    }, []);
    // Select a brush stroke from its list row (#146).
    const selectStroke = useCallback((idx: number) => {
        setSelectedStrokeIdx(idx);
        setSelectedRegionIdx(null);
    }, []);

    // Keyboard editing of the SELECTED censor region (#249): arrow keys nudge its
    // position, Shift+arrows resize it. Gives the pointer-only overlay a real keyboard
    // path (rule 6). Arrow keydowns are stopped so they don't also page-navigate images.
    const NUDGE_STEP = 0.005; // 0.5% of the image per press
    const handleCensorKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLDivElement>) => {
            if (!e.key.startsWith(`Arrow`)) return;
            if (selectedRegionIdx == null) return;
            e.preventDefault();
            e.stopPropagation();
            const dx = e.key === `ArrowLeft` ? -NUDGE_STEP : e.key === `ArrowRight` ? NUDGE_STEP : 0;
            const dy = e.key === `ArrowUp` ? -NUDGE_STEP : e.key === `ArrowDown` ? NUDGE_STEP : 0;
            const resize = e.shiftKey;
            setEdits((prev) => {
                const regions = [...(prev.censor_regions ?? [])];
                const r = regions[selectedRegionIdx];
                if (!r) return prev;
                regions[selectedRegionIdx] = resize
                    ? {
                          ...r,
                          w: Math.max(0.02, Math.min(1, r.w + dx)),
                          h: Math.max(0.02, Math.min(1, r.h + dy)),
                      }
                    : {
                          ...r,
                          x: Math.max(0, Math.min(1 - r.w, r.x + dx)),
                          y: Math.max(0, Math.min(1 - r.h, r.y + dy)),
                      };
                return { ...prev, censor_regions: regions };
            });
        },
        [selectedRegionIdx, setEdits],
    );

    // Delete / Backspace removes the SELECTED layer — a rectangle region or a brush
    // stroke — while the censor tab is armed and focus isn't in a text field (#146).
    useEffect(() => {
        if (!censorArmed) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== `Delete` && e.key !== `Backspace`) return;
            const el = document.activeElement as HTMLElement | null;
            const tag = el?.tagName;
            if (tag === `INPUT` || tag === `TEXTAREA` || tag === `SELECT` || el?.isContentEditable) {
                return;
            }
            if (selectedRegionIdx != null) {
                e.preventDefault();
                removeCensorRegion(selectedRegionIdx);
            } else if (selectedStrokeIdx != null) {
                e.preventDefault();
                removeBrushStroke(selectedStrokeIdx);
            }
        };
        document.addEventListener(`keydown`, onKey);
        return () => document.removeEventListener(`keydown`, onKey);
    }, [censorArmed, selectedRegionIdx, selectedStrokeIdx, removeCensorRegion, removeBrushStroke]);

    // Adjust the blur strength (#121): becomes the default for new blur regions,
    // and updates the SELECTED blur region in place if one is selected.
    const setRegionBlur = useCallback(
        (v: number) => {
            setBlurStrength(v);
            if (selectedRegionIdx == null) return;
            setEdits((prev) => {
                const regions = [...(prev.censor_regions ?? [])];
                const r = regions[selectedRegionIdx];
                if (!r || r.kind !== `blur`) return prev;
                regions[selectedRegionIdx] = { ...r, blur_strength: v };
                return { ...prev, censor_regions: regions };
            });
        },
        [selectedRegionIdx, setEdits],
    );

    // Regions as displayed: the in-progress move/resize overrides its base entry.
    const displayRegions = useMemo(() => {
        const base = edits.censor_regions ?? [];
        if (!pendingRegion) return base;
        return base.map((r, i) => (i === pendingRegion.idx ? pendingRegion.region : r));
    }, [edits.censor_regions, pendingRegion]);

    // -----------------------------------------------------------------------
    // Crop / straighten frame (#110) — a Lightroom-style crop rectangle inside
    // the image with corner+side resize, move, aspect lock, and a finer grid
    // while dragging. Edits `edits.crop`; the committed crop becomes the image.
    // -----------------------------------------------------------------------

    const cropOverlayRef = useRef<HTMLDivElement>(null);
    const [pendingCrop, setPendingCrop] = useState<CropRect | null>(null);
    const pendingCropRef = useRef<CropRect | null>(null);
    const setCrop = useCallback((c: CropRect | null) => {
        pendingCropRef.current = c;
        setPendingCrop(c);
    }, []);
    const [cropDragging, setCropDragging] = useState(false);
    const [cropCursorVal, setCropCursorVal] = useState<string>(`crosshair`);
    const [cropAngle, setCropAngle] = useState<number | null>(null);
    // Selected aspect ratio (null = free; ratioNorm is the normalised w/h lock).
    const [cropAspect, setCropAspect] = useState<{ label: string; ratioNorm: number | null }>({
        label: `Free`,
        ratioNorm: null,
    });
    const cropInteractionRef = useRef<
        | null
        | {
              mode: `transform` | `draw`;
              handle?: HandleId;
              start?: Pt;
              origBox?: OrientedBox;
              startAngle?: number;
              origRotation?: number;
          }
    >(null);
    // The pointerId that owns the current crop gesture (#241); a second finger is ignored.
    const cropPointerIdRef = useRef<number | null>(null);

    // The crop currently shown on the frame: the live draft overrides the stored value.
    const currentCrop = pendingCrop ?? edits.crop ?? fullCrop();

    // Reset the live crop draft + aspect when switching image (#110).
    useEffect(() => {
        pendingCropRef.current = null;
        setPendingCrop(null);
        setCropDragging(false);
        setCropAngle(null);
        setCropAspect({ label: `Free`, ratioNorm: null });
    }, [source]);

    // Enter ACCEPTS the crop (Lightroom): leave the crop tab so the cropped frame
    // becomes the image (#110). Ignored while typing in an input.
    useEffect(() => {
        if (!cropMode) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== `Enter`) return;
            // Never hijack Enter from a focused control (button/link/field) — that is its own
            // activation key. Only accept the crop when focus is on the editor surface (#238).
            if (isInteractiveElement((e.target as Element | null) ?? document.activeElement)) return;
            e.preventDefault();
            setActiveTab(`adjustments`);
        };
        document.addEventListener(`keydown`, onKey);
        return () => document.removeEventListener(`keydown`, onKey);
    }, [cropMode]);

    const getCropCoords = useCallback((clientX: number, clientY: number): Pt | null => {
        const overlay = cropOverlayRef.current;
        if (!overlay) return null;
        const rect = overlay.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return null;
        return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
    }, []);

    const cropDims = useCallback((): Dims | null => {
        const rect = cropOverlayRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0 || rect.height === 0) return null;
        return { w: rect.width, h: rect.height };
    }, []);

    const handleCropPointerDown = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (!cropMode) return;
            if (e.button !== 0) return; // middle-button drags pan (#66)
            // Ignore a second finger while one pointer already owns a crop gesture (#241).
            if (cropPointerIdRef.current !== null && cropPointerIdRef.current !== e.pointerId) return;
            blurActiveElement();
            const coords = getCropCoords(e.clientX, e.clientY);
            const dims = cropDims();
            if (!coords || !dims || !cropOverlayRef.current) return;
            e.preventDefault();
            // Capture on whichever layer received the down (the inner image-sized
            // overlay, or the outer cursor layer that extends past the image edge).
            e.currentTarget.setPointerCapture(e.pointerId);
            cropPointerIdRef.current = e.pointerId;
            const box = cropToBox(edits.crop ?? fullCrop());
            const hit = hitTest(box, coords, dims, HIT_OPTS);
            if (hit === `rotate`) {
                cropInteractionRef.current = {
                    mode: `transform`,
                    handle: `rotate`,
                    origBox: box,
                    startAngle: angleAround(coords, boxPivot(box), dims),
                    origRotation: box.rotation,
                };
                setCropAngle(box.rotation);
            } else if (hit) {
                cropInteractionRef.current = { mode: `transform`, handle: hit, origBox: box, start: coords };
            } else {
                cropInteractionRef.current = { mode: `draw`, start: coords };
            }
            setCropDragging(true);
        },
        [cropMode, getCropCoords, cropDims, edits.crop],
    );

    const handleCropPointerMove = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            // Ignore moves from a non-owning pointer while a gesture is active (#241).
            if (cropPointerIdRef.current !== null && cropPointerIdRef.current !== e.pointerId) return;
            const coords = getCropCoords(e.clientX, e.clientY);
            const dims = cropDims();
            if (!coords || !dims) return;
            const it = cropInteractionRef.current;
            if (!it) {
                const box = cropToBox(edits.crop ?? fullCrop());
                const hit = hitTest(box, coords, dims, HIT_OPTS);
                setCropCursorVal(hit ? handleCursor(box, hit, dims) : `crosshair`);
                return;
            }
            if (it.mode === `draw` && it.start) {
                const x = Math.min(it.start.x, coords.x);
                const y = Math.min(it.start.y, coords.y);
                let nb = clampCrop({ x, y, w: Math.abs(coords.x - it.start.x), h: Math.abs(coords.y - it.start.y) });
                if (cropAspect.ratioNorm) nb = clampCrop({ ...nb, h: nb.w / cropAspect.ratioNorm });
                setCrop(nb);
                return;
            }
            if (it.mode === `transform` && it.origBox) {
                const box = it.origBox;
                let next: OrientedBox;
                if (it.handle === `body` && it.start) {
                    next = moveBox(box, coords.x - it.start.x, coords.y - it.start.y);
                    if (!box.rotation) next = { ...next, ...clampCrop(next) };
                } else if (it.handle === `pivot`) {
                    next = movePivot(box, coords, dims);
                } else if (it.handle === `rotate`) {
                    const ang = angleAround(coords, boxPivot(box), dims);
                    next = rotateBox(box, it.startAngle ?? 0, ang, it.origRotation ?? 0, e.shiftKey);
                    setCropAngle(next.rotation);
                } else if (it.handle) {
                    // Clamp the drag point to the image so a resize STOPS at the image
                    // edge instead of overflowing — otherwise clampCrop "repairs" the
                    // oversized box by shoving the OPPOSITE edge inward, which looks like
                    // the far edge sliding when you drag into the letterbox (#110).
                    const rp = box.rotation ? coords : { x: clamp01(coords.x), y: clamp01(coords.y) };
                    next = resizeBox(box, it.handle, rp, dims);
                    if (cropAspect.ratioNorm) next = enforceBoxAspect(next, it.handle, cropAspect.ratioNorm);
                    if (!box.rotation) next = { ...next, ...clampCrop(next) };
                } else {
                    return;
                }
                setCrop(boxToCrop(next));
            }
        },
        [getCropCoords, cropDims, edits.crop, cropAspect.ratioNorm, setCrop],
    );

    const commitCrop = useCallback((crop: CropRect) => {
        const full = isFullCrop(crop) && !crop.rotation_deg;
        setEdits((prev) => ({ ...prev, crop: full ? null : crop }));
    }, [setEdits]);

    const handleCropPointerUp = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            // A stray up from a non-owning pointer must not end the active gesture (#241).
            if (cropPointerIdRef.current !== null && cropPointerIdRef.current !== e.pointerId) return;
            cropPointerIdRef.current = null;
            const it = cropInteractionRef.current;
            cropInteractionRef.current = null;
            e.currentTarget?.releasePointerCapture?.(e.pointerId);
            setCropDragging(false);
            setCropAngle(null);
            const pend = pendingCropRef.current;
            if (pend && it) commitCrop(pend);
            setCrop(null);
        },
        [commitCrop, setCrop],
    );

    // Pointer takeover ABORTS the crop gesture WITHOUT committing the draft (#241) — the
    // frame snaps back to the stored crop instead of being left mid-transform.
    const handleCropPointerCancel = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (cropPointerIdRef.current === null) return;
            if (cropPointerIdRef.current !== e.pointerId) return;
            cropPointerIdRef.current = null;
            cropInteractionRef.current = null;
            e.currentTarget?.releasePointerCapture?.(e.pointerId);
            setCropDragging(false);
            setCropAngle(null);
            setCrop(null);
        },
        [setCrop],
    );

    // Apply / clear an aspect-ratio preset (button or dropdown) — reshapes the
    // crop to the ratio, centred on its current centre (#110).
    const applyAspect = useCallback(
        (label: string, rw: number | null, rh: number | null) => {
            const dims = imgDimensions
                ? { w: imgDimensions.width, h: imgDimensions.height }
                : { w: 1, h: 1 };
            if (rw === null || rh === null) {
                setCropAspect({ label, ratioNorm: null });
                return;
            }
            // "Original" sentinel (0/0) → the image's own ratio.
            const ratioNorm =
                rw === 0 || rh === 0 ? 1 : ratioToNorm(rw, rh, dims);
            setCropAspect({ label, ratioNorm });
            const base = edits.crop ?? fullCrop();
            const reshaped = aspectCrop(base, ratioNorm);
            commitCrop(reshaped);
        },
        [imgDimensions, edits.crop, commitCrop],
    );

    // Reset the crop to the whole image.
    const resetCrop = useCallback(() => {
        setPendingCrop(null);
        setCropAspect({ label: `Free`, ratioNorm: null });
        setEdits((prev) => ({ ...prev, crop: null }));
    }, [setEdits]);

    // Keyboard editing of the crop rectangle (#249): arrow keys move it, Shift+arrows
    // resize it. Commits like a pointer drag so the change persists. Arrow keydowns are
    // stopped so they don't also page-navigate images.
    const handleCropKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLDivElement>) => {
            if (!e.key.startsWith(`Arrow`)) return;
            e.preventDefault();
            e.stopPropagation();
            const step = 0.005;
            const dx = e.key === `ArrowLeft` ? -step : e.key === `ArrowRight` ? step : 0;
            const dy = e.key === `ArrowUp` ? -step : e.key === `ArrowDown` ? step : 0;
            const base = edits.crop ?? fullCrop();
            const next: CropRect = e.shiftKey
                ? { ...base, ...clampCrop({ x: base.x, y: base.y, w: base.w + dx, h: base.h + dy }) }
                : { ...base, ...clampCrop({ x: base.x + dx, y: base.y + dy, w: base.w, h: base.h }) };
            commitCrop(next);
        },
        [edits.crop, commitCrop],
    );

    // -----------------------------------------------------------------------
    // Wheel zoom
    // -----------------------------------------------------------------------

    // Zoom on wheel via a NON-passive native listener (callback ref). React's `onWheel`
    // is registered passive, so `preventDefault` there is ignored AND floods the console
    // with "Unable to preventDefault inside passive event listener invocation"; a native
    // `{ passive: false }` listener zooms the editor without scrolling the page.
    // Live view transform, mirrored into a ref so the native (non-React) wheel listener can
    // read the CURRENT pan/zoom/rotation without re-binding on every change (#245).
    const viewRef = useRef({ zoom, panX, panY, rotationFillScale, rotationDeg: edits.rotation_deg ?? 0, cropCommitted });
    viewRef.current = { zoom, panX, panY, rotationFillScale, rotationDeg: edits.rotation_deg ?? 0, cropCommitted };

    // Mirror the image size into a ref so the ResizeObserver + fit recompute (set up
    // once, stable) always read the CURRENT image without re-binding.
    const imgDimRef = useRef(imgDimensions);
    imgDimRef.current = imgDimensions;
    // Recompute the contain-fit display size from the area's CURRENT size + image
    // aspect (#179). Stable (reads refs), so listeners never need re-binding.
    const recomputeFit = useCallback(() => {
        const node = areaNodeRef.current;
        const dim = imgDimRef.current;
        if (!node || !dim) return;
        const r = node.getBoundingClientRect();
        setFitDims((prev) => {
            const next = containFit(r.width, r.height, dim.width, dim.height);
            if (!next) return prev;
            // Round to avoid a resize feedback loop from sub-pixel jitter.
            const w = Math.round(next.w);
            const h = Math.round(next.h);
            if (prev && prev.w === w && prev.h === h) return prev;
            return { w, h };
        });
    }, []);

    const wheelCleanupRef = useRef<(() => void) | null>(null);
    const areaObserverRef = useRef<ResizeObserver | null>(null);
    const viewerAreaRef = useCallback((node: HTMLDivElement | null) => {
        wheelCleanupRef.current?.();
        wheelCleanupRef.current = null;
        areaObserverRef.current?.disconnect();
        areaObserverRef.current = null;
        areaNodeRef.current = node;
        if (!node) return;
        // Keep the image fitted as the viewer area resizes (panel drag, window resize).
        const observer = new ResizeObserver(() => recomputeFit());
        observer.observe(node);
        areaObserverRef.current = observer;
        recomputeFit();
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const v = viewRef.current;
            const factor = e.deltaY < 0 ? 1.1 : 0.9;
            const nextZoom = Math.max(0.25, Math.min(8, v.zoom * factor));
            if (nextZoom === v.zoom) return;
            // Focal-point zoom (#245): keep the image point under the cursor fixed instead of
            // zooming about the wrapper's centre origin. The translate sits inside the
            // `rotate·scale` frame, so t' = t + R(-rot)·q·(1/s' − 1/s) where q is the cursor
            // offset from the element centre and s the full (zoom×fill) scale.
            const rect = node.getBoundingClientRect();
            const qx = e.clientX - (rect.left + rect.width / 2);
            const qy = e.clientY - (rect.top + rect.height / 2);
            const rot = v.cropCommitted ? 0 : (v.rotationDeg * Math.PI) / 180;
            const fill = v.cropCommitted ? 1 : v.rotationFillScale;
            const s = v.zoom * fill;
            const sNext = nextZoom * fill;
            const cos = Math.cos(rot);
            const sin = Math.sin(rot);
            const rqx = cos * qx + sin * qy; // R(-rot)·q
            const rqy = -sin * qx + cos * qy;
            const k = 1 / sNext - 1 / s;
            setPanX(v.panX + rqx * k);
            setPanY(v.panY + rqy * k);
            setZoom(nextZoom);
        };
            node.addEventListener(`wheel`, onWheel, { passive: false });
            wheelCleanupRef.current = () => node.removeEventListener(`wheel`, onWheel);
        },
        [recomputeFit],
    );

    // Refit when the image (its aspect) changes.
    useEffect(() => {
        recomputeFit();
    }, [imgDimensions, recomputeFit]);

    const resetZoom = useCallback(() => {
        setZoom(1);
        setPanX(0);
        setPanY(0);
    }, []);

    // On-screen zoom controls (#250): wheel zoom is unavailable on touch devices, so the
    // sidebar footer exposes explicit +/- buttons (also used by pinch-to-zoom below). Same
    // clamp as the wheel handler.
    const ZOOM_MIN = 0.25;
    const ZOOM_MAX = 8;
    const zoomBy = useCallback((factor: number) => {
        setZoom((z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z * factor)));
    }, []);
    const zoomIn = useCallback(() => zoomBy(1.25), [zoomBy]);
    const zoomOut = useCallback(() => zoomBy(0.8), [zoomBy]);

    // -----------------------------------------------------------------------
    // Drag-to-pan (#66). Middle-button drags pan with ANY tool active; a plain
    // left-drag pans when zoomed in and no draw tool is armed (so it never
    // steals a crop/censor drag). The wrapper applies `scale() translate()`, so
    // the translate is in PRE-scale local pixels → divide the mouse delta by the
    // zoom factor for 1:1 on-screen movement.
    // -----------------------------------------------------------------------
    const panRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
    const [panning, setPanning] = useState(false);
    // Pinch-to-zoom (#250): touch devices have no wheel, so track active pointers on the
    // viewer area and drive `zoom` from the distance between two of them.
    const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
    const pinchDistance = (): number => {
        const pts = [...pointersRef.current.values()];
        if (pts.length < 2) return 0;
        return Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
    };
    // A plain left-drag pans only when NO draw tool is armed — otherwise it would steal a
    // crop/censor/spot gesture. `spotArmed` was missing here, so on the spot tab at zoom > 1
    // a left pointerdown both started a spot AND re-captured to the pan handler, panning the
    // image and orphaning the half-placed spot (#247). Middle-button / Space still pan.
    const canPanLeft = !cropMode && !censorArmed && !spotArmed && zoom > 1;
    // Hold SPACE → hand cursor → left-drag pans the view, exactly like Photoshop —
    // and it works with ANY tool armed (censor/crop), because while space is held
    // the tool overlays go `pointer-events-none` so the pan handler gets the drag
    // (#140).
    const [spaceHeld, setSpaceHeld] = useState(false);
    useEffect(() => {
        // Space arms a pan while the editor is open. Scope (reconciles #238 + #172):
        //  • A TEXT field (input/textarea/contenteditable) → Space types; never pan.
        //  • A focusable control on the PAGE, OUTSIDE this editor → Space keeps its own
        //    meaning (activates that button); we don't hijack it (#238).
        //  • Otherwise — the editor canvas OR one of the editor's OWN controls (e.g. the
        //    "visualize spots" toggle that keeps focus after a click) → Space PANS and
        //    does NOT activate the focused editor control (#172). Buttons stay keyboard-
        //    operable via Enter.
        // In readOnly mode there is nothing to pan, so we don't register the handler.
        if (readOnly) return;
        const onDown = (e: KeyboardEvent) => {
            if (e.code !== `Space` && e.key !== ` `) return;
            const active = document.activeElement;
            if (isTextEditingElement(active)) return;
            if (
                isInteractiveElement(active) &&
                active instanceof Element &&
                !active.closest(EDITOR_ROOT_SELECTOR)
            ) {
                return; // a page button outside the editor keeps its own Space (#238)
            }
            e.preventDefault(); // pan, not page-scroll / not activate the focused editor control
            setSpaceHeld(true);
        };
        const onUp = (e: KeyboardEvent) => {
            if (e.code !== `Space` && e.key !== ` `) return;
            setSpaceHeld(false);
        };
        // If focus leaves the window mid-hold, drop the pan affordance.
        const onBlur = () => setSpaceHeld(false);
        document.addEventListener(`keydown`, onDown);
        document.addEventListener(`keyup`, onUp);
        window.addEventListener(`blur`, onBlur);
        return () => {
            document.removeEventListener(`keydown`, onDown);
            document.removeEventListener(`keyup`, onUp);
            window.removeEventListener(`blur`, onBlur);
            // Never leave a phantom pan armed when the canvas view goes away
            // (e.g. navigating to a clean image closes the editor) (#140).
            setSpaceHeld(false);
        };
    }, [readOnly]);

    const handleViewerPointerDown = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            // Track every pointer so a second touch can start a pinch (#250).
            pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pointersRef.current.size >= 2) {
                // Two fingers → pinch-zoom; abandon any in-progress pan.
                panRef.current = null;
                setPanning(false);
                pinchRef.current = { startDist: pinchDistance(), startZoom: zoom };
                return;
            }
            const isPan = e.button === 1 || (e.button === 0 && (spaceHeld || canPanLeft));
            if (!isPan) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            panRef.current = { x: e.clientX, y: e.clientY, panX, panY };
            setPanning(true);
        },
        [canPanLeft, spaceHeld, panX, panY, zoom],
    );

    const handleViewerPointerMove = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            // Pinch: drive zoom from the change in two-pointer distance (#250).
            if (pointersRef.current.has(e.pointerId)) {
                pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }
            const pinch = pinchRef.current;
            if (pinch && pointersRef.current.size >= 2) {
                const dist = pinchDistance();
                if (pinch.startDist > 0 && dist > 0) {
                    const next = pinch.startZoom * (dist / pinch.startDist);
                    setZoom(Math.max(0.25, Math.min(8, next)));
                }
                return;
            }
            const p = panRef.current;
            if (!p) return;
            const cr = e.currentTarget.getBoundingClientRect();
            // No hard constraints (#158): bound the pan to the image's OWN extent
            // plus a full viewport of slack on each side. That lets you drag the
            // image all the way to (and past) its edge — e.g. to pull the right
            // edge out from under the right-side editor panel — instead of being
            // stopped one viewport in. Still bounded (by the image size) so it can
            // never be flung infinitely off-screen and lost. Values are in PRE-scale
            // local px, so divide the on-screen canvas size by the zoom factor.
            const canvasRect = canvasRef.current?.getBoundingClientRect();
            const imgLocalW = canvasRect ? canvasRect.width / zoom : cr.width / zoom;
            const imgLocalH = canvasRect ? canvasRect.height / zoom : cr.height / zoom;
            const maxX = imgLocalW + cr.width / zoom;
            const maxY = imgLocalH + cr.height / zoom;
            const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
            // The translate lives INSIDE the wrapper's `rotate(deg) scale(zoom*fill)` frame
            // (#245): a raw screen delta must be un-rotated by -deg and divided by the full
            // scale (zoom × cover-fill), otherwise a straightened image pans diagonally and
            // too fast. When the crop is committed the wrapper is just `scale(zoom) translate`
            // (no rotation / fill), so both reduce to the plain zoom divide.
            const rot = cropCommitted ? 0 : ((edits.rotation_deg ?? 0) * Math.PI) / 180;
            const scale = zoom * (cropCommitted ? 1 : rotationFillScale);
            const dxScreen = e.clientX - p.x;
            const dyScreen = e.clientY - p.y;
            const cos = Math.cos(rot);
            const sin = Math.sin(rot);
            const dxLocal = (cos * dxScreen + sin * dyScreen) / scale;
            const dyLocal = (-sin * dxScreen + cos * dyScreen) / scale;
            setPanX(clamp(p.panX + dxLocal, maxX));
            setPanY(clamp(p.panY + dyLocal, maxY));
        },
        [zoom, cropCommitted, edits.rotation_deg, rotationFillScale],
    );

    const handleViewerPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        pointersRef.current.delete(e.pointerId);
        // End the pinch once fewer than two pointers remain (#250).
        if (pointersRef.current.size < 2) pinchRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
        if (!panRef.current) return;
        panRef.current = null;
        setPanning(false);
    }, []);

    // Slider thumbs and ColorCurves points consume arrow keys natively. Keep
    // those keydowns from bubbling to the global MOWS hotkey listener (on
    // `document`), which binds ArrowLeft/Right to prev/next image — otherwise
    // nudging a slider would also navigate away. MOWS only stands down for
    // input/textarea/select/contentEditable, not role=slider, so we gate here.
    const stopArrowKeys = useCallback((e: React.KeyboardEvent) => {
        if (e.key.startsWith(`Arrow`)) e.stopPropagation();
    }, []);

    // -----------------------------------------------------------------------
    // No item
    // -----------------------------------------------------------------------

    // While the source is still decoding, show a neutral placeholder (all hooks
    // above have already run, so this conditional return is safe).
    if (!imgDimensions) {
        return (
            <div
                className={cn(
                    `flex h-full items-center justify-center bg-black/90 text-muted-foreground`,
                    rootClassName,
                )}
                style={style}
            >
                <LuImage className={`size-10 opacity-30`} />
            </div>
        );
    }

    // -----------------------------------------------------------------------
    // Render
    // -----------------------------------------------------------------------

    return (
        <div
            ref={_ref}
            className={cn(
                `group relative flex h-full flex-row overflow-hidden bg-black/90`,
                rootClassName,
            )}
            style={style}
            data-testid={`image-editor`}
        >
            {/* Image area — heavier <canvas> WYSIWYG preview when the image is
                edited or the editor is open, else the lightweight ImageViewer.
                The editing menu lives in a right-docked sidebar (#103). */}
            <div
                className={cn(
                    // `touch-none` so the browser's own pinch/pan gestures don't fight the
                    // editor's pinch-to-zoom + drag-to-pan on touch devices (#250).
                    `relative flex min-h-0 min-w-0 flex-1 touch-none items-center justify-center overflow-hidden`,
                    panning ? `cursor-grabbing` : (spaceHeld || canPanLeft) ? `cursor-grab` : ``,
                )}
                ref={viewerAreaRef}
                onPointerDown={handleViewerPointerDown}
                onPointerMove={handleViewerPointerMove}
                onPointerUp={handleViewerPointerUp}
                onPointerCancel={handleViewerPointerUp}
                data-testid={`editor-canvas-area`}
            >
                {(
                    <>
                        {/* Rotation + zoom wrapper — inline transform because the
                            values are runtime-computed numbers. The wrapper hugs
                            the canvas, so the overlays below map to image space. */}
                        <div
                            style={{
                                // While editing: CSS rotation (live straighten) + auto-crop
                                // fill (#89) + zoom/pan. For the COMMITTED crop view the
                                // straighten is already baked into the canvas, so the wrapper
                                // only zooms/pans (no CSS rotation) (#120).
                                transform: cropCommitted
                                    ? `scale(${zoom}) translate(${panX}px, ${panY}px)`
                                    : `rotate(${edits.rotation_deg ?? 0}deg) scale(${zoom * rotationFillScale}) translate(${panX}px, ${panY}px)`,
                                transformOrigin: `center center`,
                            }}
                            className={`relative`}
                            data-testid={`canvas-transform`}
                        >
                            <canvas
                                ref={canvasRef}
                                role={`img`}
                                className={`block object-contain`}
                                // Explicit contain-fit display size (#179): a % max-height
                                // can't fit a portrait image here (the wrapper has no
                                // definite height), so we size the canvas to the computed
                                // fit. Runtime numbers → inline style. Falls back to the
                                // old max-*-full until the first fit is measured.
                                style={
                                    fitDims
                                        ? { width: `${fitDims.w}px`, height: `${fitDims.h}px` }
                                        : { maxWidth: `100%`, maxHeight: `100%` }
                                }
                                aria-label={t.imageEdit.imagePreviewLabel}
                            />

                            {/* Censor regions as editable, ORIENTED layers (#94/#118).
                                Each region is drawn as its axis-aligned rect rotated by
                                CSS `rotate()` about its pivot, so the outline matches the
                                rotated censor in the canvas/publish render exactly. */}
                            {/* The censor outline layers are EDITING affordances — only
                                shown on the censor tab (#124). When not editing, the canvas
                                already bakes the censor (black/blur), so the image looks
                                exactly as it will be exported, with no red outlines; and
                                nothing covers the Edit FAB. */}
                            {/* Show the outlines while editing on the censor tab, OR whenever
                                the host toggles `highlightCensorRegions` (#178) — but not in the
                                committed-crop view, where the canvas is cropped yet the region
                                coords are full-image, so an overlay would misalign. */}
                            {(censorArmed || (highlightCensorRegions && !cropCommitted)) &&
                                displayRegions.map((region, idx) => {
                                const selected = censorArmed && selectedRegionIdx === idx;
                                const hovered = censorArmed && hoveredRegionIdx === idx && !selected;
                                const box = regionToBox(region);
                                const piv = boxPivot(box);
                                // Pivot expressed relative to the region div (percent).
                                const originX = box.w !== 0 ? ((piv.x - box.x) / box.w) * 100 : 50;
                                const originY = box.h !== 0 ? ((piv.y - box.y) / box.h) * 100 : 50;
                                // The outline must stay a CONSTANT on-screen thickness at any zoom.
                                // The div lives inside the `scale(zoom)` wrapper, so a fixed `border-2`
                                // would render at 2px×zoom (thicker when zoomed in). Divide the px widths
                                // by `zoom` — the SAME counter-scale the transform handles use — so the
                                // border + its dark casing are always exactly N screen-pixels.
                                const outline = selected
                                    ? { w: 2, color: `rgb(255,255,255)`, shadow: 0.85 as number | null }
                                    : hovered
                                      ? { w: 1, color: `rgba(255,255,255,0.7)`, shadow: 0.45 as number | null }
                                      : highlightCensorRegions
                                        ? // #178 "show censored areas": a bright, always-visible outline.
                                          { w: 2, color: `rgb(245,158,11)`, shadow: 0.7 as number | null } // amber-500
                                        : { w: 1, color: `transparent`, shadow: null as number | null };
                                return (
                                    <div
                                        key={idx}
                                        data-testid={`censor-region`}
                                        data-selected={selected ? `true` : `false`}
                                        data-hovered={hovered ? `true` : `false`}
                                        data-rotation={box.rotation.toFixed(2)}
                                        /* No coloured fill: the canvas already bakes the censor at its
                                           ACTUAL colour (black/blur), so the region shows exactly what
                                           will be exported — no red outline or red fill (#145). The div
                                           is only a selection/hover affordance: a neutral white outline
                                           when selected, a subtle white hairline on hover (#144/#141). */
                                        className={`pointer-events-none absolute`}
                                        /* inline style: runtime-computed from normalised coords + rotation.
                                           Border width + shadow spread are /zoom so they stay constant on
                                           screen regardless of zoom (the div is inside the scaled wrapper). */
                                        style={{
                                            left: `${box.x * 100}%`,
                                            top: `${box.y * 100}%`,
                                            width: `${box.w * 100}%`,
                                            height: `${box.h * 100}%`,
                                            transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
                                            transformOrigin: `${originX}% ${originY}%`,
                                            borderStyle: `solid`,
                                            borderWidth: `${outline.w / zoom}px`,
                                            borderColor: outline.color,
                                            boxShadow:
                                                outline.shadow != null
                                                    ? `0 0 0 ${1 / zoom}px rgba(0,0,0,${outline.shadow})`
                                                    : undefined,
                                        }}
                                    />
                                );
                            })}

                            {/* Transform handles for the selected layer (#118) —
                                hollow white squares with a black outline at every
                                corner AND side midpoint, plus a movable pivot. All are
                                pointer-events-none; the overlay does the hit-testing. */}
                            {censorArmed &&
                                selectedRegionIdx != null &&
                                displayRegions[selectedRegionIdx] &&
                                imgDimensions &&
                                (() => {
                                    const box = regionToBox(displayRegions[selectedRegionIdx]);
                                    const hDims: Dims = {
                                        w: imgDimensions.width,
                                        h: imgDimensions.height,
                                    };
                                    const piv = boxPivot(box);
                                    return (
                                        <>
                                            {ALL_HANDLE_IDS.map((id) => {
                                                const p = worldHandlePoint(box, id, hDims);
                                                // Centred hollow square: straddles the edge → sides 50/50,
                                                // corners ¾ outside / ¼ inside (the inner quadrant) (#120).
                                                return (
                                                    <div
                                                        key={id}
                                                        data-testid={`censor-handle`}
                                                        data-handle={id}
                                                        /* Small filled-white square with a 1px dark outline —
                                                           the Photoshop free-transform handle, neutral (not
                                                           blue) and noticeably smaller than before (#141). */
                                                        className={`pointer-events-none absolute size-2 border border-black/80 bg-white`}
                                                        /* inline style: runtime position + counter-scale by 1/zoom
                                                           so the handle keeps a CONSTANT on-screen size at any zoom (#130) */
                                                        style={{
                                                            left: `${p.x * 100}%`,
                                                            top: `${p.y * 100}%`,
                                                            transform: `translate(-50%, -50%) scale(${1 / zoom})`,
                                                        }}
                                                    />
                                                );
                                            })}
                                            {/* Movable rotation pivot — a hollow ring (#118). */}
                                            <div
                                                data-testid={`censor-pivot`}
                                                /* Smaller neutral pivot ring (#141). */
                                                className={`pointer-events-none absolute size-2.5 rounded-full border border-white bg-black/30 shadow-[0_0_0_1px_rgba(0,0,0,0.85)]`}
                                                /* inline style: runtime pivot position + 1/zoom counter-scale so
                                                   the pivot ring keeps a constant on-screen size (#130) */
                                                style={{
                                                    left: `${piv.x * 100}%`,
                                                    top: `${piv.y * 100}%`,
                                                    transform: `translate(-50%, -50%) scale(${1 / zoom})`,
                                                }}
                                            />
                                            {/* Live angle readout while rotating. */}
                                            {rotatingAngle != null && (
                                                <div
                                                    data-testid={`censor-angle`}
                                                    className={`pointer-events-none absolute rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white`}
                                                    /* inline style: runtime position + 1/zoom counter-scale so the
                                                       readout keeps a constant on-screen size + offset (#130) */
                                                    style={{
                                                        left: `${piv.x * 100}%`,
                                                        top: `calc(${piv.y * 100}% - ${22 / zoom}px)`,
                                                        transform: `translate(-50%, -50%) scale(${1 / zoom})`,
                                                    }}
                                                >
                                                    {Math.round(rotatingAngle)}°
                                                </div>
                                            )}
                                        </>
                                    );
                                })()}

                            {/* Active drag preview — a neutral marquee (no red), matching the
                                Photoshop marching-ants look the committed regions use (#145). */}
                            {drawingRect && (
                                <div
                                    className={`pointer-events-none absolute bg-white/10`}
                                    /* inline style: runtime-computed from live drag coords. Border +
                                       shadow are /zoom so the marquee stays a constant on-screen
                                       thickness inside the scaled wrapper. */
                                    style={{
                                        left: `${drawingRect.x * 100}%`,
                                        top: `${drawingRect.y * 100}%`,
                                        width: `${drawingRect.w * 100}%`,
                                        height: `${drawingRect.h * 100}%`,
                                        borderStyle: `dashed`,
                                        borderWidth: `${1 / zoom}px`,
                                        borderColor: `rgb(255,255,255)`,
                                        boxShadow: `0 0 0 ${1 / zoom}px rgba(0,0,0,0.5)`,
                                    }}
                                />
                            )}

                            {/* Brush footprint ring (#128/#147/#149): a THIN circle the
                                size of the brush that replaces the hidden OS cursor and
                                tracks the pointer EXACTLY. Always mounted while the brush
                                tool is armed — hidden (`hidden`) until the imperative
                                positioner shows + places it, so updates carry zero render
                                lag. The rings carry NO React `style` prop on purpose: that
                                would let a re-render clobber the imperative left/top/width.
                                The faint dashed inner ring marks the feather edge. Subtle
                                1px strokes, Photoshop-style. */}
                            {((censorArmed && censorTool === `brush`) || spotArmed) && (
                                <>
                                    <div
                                        ref={brushRingRef}
                                        data-testid={`brush-preview`}
                                        data-resizing={`false`}
                                        className={`pointer-events-none absolute hidden aspect-[1/1] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/90 shadow-[0_0_1px_1px_rgba(0,0,0,0.35)]`}
                                    />
                                    <div
                                        ref={brushFeatherRingRef}
                                        data-testid={`brush-feather-zone`}
                                        className={`pointer-events-none absolute hidden aspect-[1/1] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/40`}
                                    />
                                </>
                            )}

                            {/* Censor interaction overlay — sits exactly over the
                                image so coords map to image space (not the letterbox).
                                Pointer capture lets a drag continue (and clamp to the
                                edge, #101) even when the cursor leaves the image. */}
                            {censorArmed && (
                                <div
                                    ref={overlayRef}
                                    className={cn(
                                        `absolute inset-0 touch-none`,
                                        // While SPACE is held, let the pan handler beneath
                                        // receive the drag instead of censoring (#140).
                                        spaceHeld && `pointer-events-none`,
                                    )}
                                    /* inline style: cursor is runtime-computed from the
                                       handle/zone under the pointer (resize / rotate / move),
                                       and `none` for the brush tool, whose ring IS the cursor */
                                    style={{ cursor: hoverCursor }}
                                    // Keyboard path for the pointer-only overlay (#249): focusable
                                    // application surface; arrow keys nudge / Shift+arrows resize
                                    // the selected region.
                                    role={`application`}
                                    tabIndex={0}
                                    aria-label={t.imageEdit.censorRegionsLabel}
                                    onKeyDown={handleCensorKeyDown}
                                    onPointerDown={handleCensorPointerDown}
                                    onPointerMove={handleCensorPointerMove}
                                    onPointerUp={handleCensorPointerUp}
                                    onPointerCancel={handleCensorPointerCancel}
                                    onLostPointerCapture={handleCensorPointerCancel}
                                    onContextMenu={(e) => {
                                        // Swallow the browser context menu so Alt + RIGHT-drag
                                        // resizes the brush instead of opening a menu (#148).
                                        e.preventDefault();
                                    }}
                                    onPointerLeave={() => {
                                        // Hide the brush ring when the cursor leaves the image
                                        // (but keep it while actively Alt-resizing) (#128/#149).
                                        if (interactionRef.current?.mode !== `resize`) hideBrushRing();
                                        // Drop the hover affordance too, so a region's hover
                                        // hairline never sticks after the pointer leaves (#144).
                                        if (!interactionRef.current) {
                                            setHoveredRegionIdx(null);
                                            if (censorTool !== `brush`) setHoverCursor(`crosshair`);
                                        }
                                    }}
                                    data-testid={`censor-overlay`}
                                />
                            )}

                            {/* Spot removal / heal interaction overlay (#157). Click on a
                                dust spot and (optionally) drag to a clean SOURCE area; the
                                live preview heals it. Shares overlayRef with the censor
                                overlay (mutually exclusive tabs) so the coord maths is
                                identical. The ring (above) IS the cursor → cursor:none. */}
                            {spotArmed && (
                                <div
                                    ref={overlayRef}
                                    className={cn(
                                        `absolute inset-0 touch-none`,
                                        spaceHeld && `pointer-events-none`,
                                    )}
                                    /* inline style: 'none' → the brush ring is the cursor for
                                       placing; 'grab'/'grabbing' over an existing spot ring (#149) */
                                    style={{ cursor: spotCursor }}
                                    // Keyboard path (#249): Enter/Space places a heal spot at
                                    // the image centre so the tool works without a pointer.
                                    role={`application`}
                                    tabIndex={0}
                                    aria-label={t.imageEdit.spotsLabel}
                                    onKeyDown={handleSpotKeyDown}
                                    onPointerDown={handleSpotPointerDown}
                                    onPointerMove={handleSpotPointerMove}
                                    onPointerUp={handleSpotPointerUp}
                                    onPointerCancel={handleSpotPointerCancel}
                                    onLostPointerCapture={handleSpotPointerCancel}
                                    onContextMenu={(e) => {
                                        // Swallow the browser menu so Alt + RIGHT-drag resizes
                                        // the brush instead of opening a context menu (#148).
                                        e.preventDefault();
                                    }}
                                    onPointerLeave={() => {
                                        if (!spotResizeRef.current && !spotDraggingRef.current && !spotEditRef.current) {
                                            hideBrushRing();
                                            setSpotCursor(`none`);
                                        }
                                    }}
                                    data-testid={`spot-overlay`}
                                >
                                    {/* Lightroom-style heal indicators (#157): EVERY spot —
                                        committed and the one being placed — shows a TARGET ring,
                                        a SOURCE ring (dashed) and an arrow from source → target, so
                                        the clone origin is always visible. One SVG in image-pixel
                                        space with `preserveAspectRatio` matching the canvas's
                                        object-contain keeps circles round and aligned at any zoom. */}
                                    {imgDimensions &&
                                        (() => {
                                            const committedSpots = (edits.heal_spots ?? []).map(
                                                (s, i) =>
                                                    pendingSpotEdit && i === pendingSpotEdit.idx
                                                        ? pendingSpotEdit.spot
                                                        : s,
                                            );
                                            const spots = [
                                                ...committedSpots,
                                                ...(pendingSpot ? [pendingSpot] : []),
                                            ];
                                            if (spots.length === 0) return null;
                                            const iw = imgDimensions.width;
                                            const ih = imgDimensions.height;
                                            return (
                                                <svg
                                                    data-testid={`spot-indicators`}
                                                    className={`pointer-events-none absolute inset-0 h-full w-full overflow-visible`}
                                                    viewBox={`0 0 ${iw} ${ih}`}
                                                    preserveAspectRatio={`xMidYMid meet`}
                                                >
                                                    {spots.map((spot, index) => {
                                                        const tx = spot.target[0] * iw;
                                                        const ty = spot.target[1] * ih;
                                                        const sx = spot.source[0] * iw;
                                                        const sy = spot.source[1] * ih;
                                                        const radius = Math.max(spot.radius * iw, 1);
                                                        const angle = Math.atan2(ty - sy, tx - sx);
                                                        // Arrow tip at the target-ring edge, pointing in.
                                                        const tipX = tx - Math.cos(angle) * radius;
                                                        const tipY = ty - Math.sin(angle) * radius;
                                                        // Fixed arrowhead size (a fraction of the image), so it does NOT grow or
                                                        // shrink with the spot's radius — only the rings track the spot size.
                                                        const head = iw * 0.005;
                                                        const baseX = tipX - Math.cos(angle) * head;
                                                        const baseY = tipY - Math.sin(angle) * head;
                                                        const wing = head * 0.55;
                                                        return (
                                                            <g
                                                                key={index}
                                                                className={`stroke-white fill-white`}
                                                                /* inline style: static drop-shadow so the
                                                                   indicator reads on any photo. */
                                                                style={{ filter: `drop-shadow(0 0 1px rgba(0,0,0,0.8))` }}
                                                            >
                                                                <line
                                                                    x1={sx}
                                                                    y1={sy}
                                                                    x2={baseX}
                                                                    y2={baseY}
                                                                    strokeWidth={1.5}
                                                                    vectorEffect={`non-scaling-stroke`}
                                                                />
                                                                <polygon
                                                                    points={`${tipX},${tipY} ${baseX - Math.sin(angle) * wing},${baseY + Math.cos(angle) * wing} ${baseX + Math.sin(angle) * wing},${baseY - Math.cos(angle) * wing}`}
                                                                    stroke={`none`}
                                                                />
                                                                <circle
                                                                    data-testid={`spot-source-ring`}
                                                                    cx={sx}
                                                                    cy={sy}
                                                                    r={radius}
                                                                    fill={`none`}
                                                                    strokeWidth={1.5}
                                                                    strokeDasharray={`6 4`}
                                                                    vectorEffect={`non-scaling-stroke`}
                                                                />
                                                                <circle
                                                                    data-testid={`spot-target-ring`}
                                                                    cx={tx}
                                                                    cy={ty}
                                                                    r={radius}
                                                                    fill={`none`}
                                                                    strokeWidth={1.5}
                                                                    vectorEffect={`non-scaling-stroke`}
                                                                />
                                                            </g>
                                                        );
                                                    })}
                                                </svg>
                                            );
                                        })()}
                                </div>
                            )}

                            {/* Lightroom-style crop frame (#110/#120) — an ORIENTED
                                rectangle inside the image; the surround is dimmed; a
                                rule-of-thirds grid (finer while dragging) sits inside.
                                Drag corners/sides to resize, the body to move, the
                                outside to ROTATE around the movable pivot. Handles are
                                hollow white squares straddling the edge (corners ¾ out
                                / ¼ in, sides 50/50). */}
                            {cropMode &&
                                imgDimensions &&
                                (() => {
                                    const box = cropToBox(currentCrop);
                                    const hDims: Dims = {
                                        w: imgDimensions.width,
                                        h: imgDimensions.height,
                                    };
                                    const piv = boxPivot(box);
                                    const originX = box.w !== 0 ? ((piv.x - box.x) / box.w) * 100 : 50;
                                    const originY = box.h !== 0 ? ((piv.y - box.y) / box.h) * 100 : 50;
                                    return (
                                        <>
                                            <div
                                                data-testid={`crop-frame`}
                                                data-crop={`${currentCrop.x.toFixed(4)},${currentCrop.y.toFixed(4)},${currentCrop.w.toFixed(4)},${currentCrop.h.toFixed(4)}`}
                                                data-rotation={box.rotation.toFixed(2)}
                                                className={`pointer-events-none absolute`}
                                                /* inline style: runtime crop rect + rotation + dimmed surround */
                                                style={{
                                                    left: `${box.x * 100}%`,
                                                    top: `${box.y * 100}%`,
                                                    width: `${box.w * 100}%`,
                                                    height: `${box.h * 100}%`,
                                                    transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
                                                    transformOrigin: `${originX}% ${originY}%`,
                                                    boxShadow: `0 0 0 9999px rgba(0,0,0,0.5)`,
                                                }}
                                            >
                                                {/* Border + casing /zoom so the crop outline is a constant
                                                    on-screen thickness at any zoom (inside the scaled wrapper). */}
                                                <div
                                                    className={`absolute inset-0`}
                                                    style={{
                                                        borderStyle: `solid`,
                                                        borderWidth: `${1 / zoom}px`,
                                                        borderColor: `rgb(255,255,255)`,
                                                        boxShadow: `0 0 0 ${1 / zoom}px rgba(0,0,0,0.85)`,
                                                    }}
                                                />
                                                <CropGrid fine={cropDragging} zoom={zoom} />
                                            </div>
                                            {/* Centred hollow square handles at the rotated corner +
                                                side positions (sides 50/50, corners ¾ out / ¼ in). */}
                                            {ALL_HANDLE_IDS.map((id) => {
                                                const p = worldHandlePoint(box, id, hDims);
                                                return (
                                                    <div
                                                        key={id}
                                                        data-testid={`crop-handle`}
                                                        data-handle={id}
                                                        className={`pointer-events-none absolute size-2 border border-white bg-transparent shadow-[0_0_0_1px_rgba(0,0,0,0.9)]`}
                                                        /* inline style: runtime position + counter-scale by 1/zoom
                                                           so the handle keeps a CONSTANT on-screen size at any zoom (#130) */
                                                        style={{
                                                            left: `${p.x * 100}%`,
                                                            top: `${p.y * 100}%`,
                                                            transform: `translate(-50%, -50%) scale(${1 / zoom})`,
                                                        }}
                                                    />
                                                );
                                            })}
                                            {/* Movable rotation pivot — a hollow ring (#120). */}
                                            <div
                                                data-testid={`crop-pivot`}
                                                className={`pointer-events-none absolute size-3.5 rounded-full border-2 border-white bg-transparent shadow-[0_0_0_1px_rgba(0,0,0,0.9)]`}
                                                /* inline style: runtime pivot position + 1/zoom counter-scale so
                                                   the pivot ring keeps a constant on-screen size (#130) */
                                                style={{
                                                    left: `${piv.x * 100}%`,
                                                    top: `${piv.y * 100}%`,
                                                    transform: `translate(-50%, -50%) scale(${1 / zoom})`,
                                                }}
                                            />
                                            {/* Live angle readout while rotating the crop. */}
                                            {cropAngle != null && (
                                                <div
                                                    data-testid={`crop-angle`}
                                                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white`}
                                                    /* inline style: runtime-computed, above the pivot */
                                                    style={{ left: `${piv.x * 100}%`, top: `calc(${piv.y * 100}% - 22px)` }}
                                                >
                                                    {Math.round(cropAngle)}°
                                                </div>
                                            )}
                                            {/* OUTER cursor/drag layer — extends a little PAST the
                                                image edge (below the inner overlay) so an edge handle's
                                                resize cursor + grab zone cover its WHOLE area, even the
                                                half that straddles outside the image. Coords still map
                                                via the inner image-sized crop-overlay, so the crop
                                                geometry (and the e2e that measures it) is unchanged (#110). */}
                                            <div
                                                className={cn(
                                                    `absolute -inset-3 touch-none`,
                                                    spaceHeld && `pointer-events-none`,
                                                )}
                                                style={{ cursor: cropCursorVal }}
                                                onPointerDown={handleCropPointerDown}
                                                onPointerMove={handleCropPointerMove}
                                                onPointerUp={handleCropPointerUp}
                                                onPointerCancel={handleCropPointerCancel}
                                                onLostPointerCapture={handleCropPointerCancel}
                                            />
                                            <div
                                                ref={cropOverlayRef}
                                                className={cn(
                                                    `absolute inset-0 touch-none`,
                                                    // SPACE held → pan instead of cropping (#140).
                                                    spaceHeld && `pointer-events-none`,
                                                )}
                                                /* inline style: cursor reflects the crop handle/zone */
                                                style={{ cursor: cropCursorVal }}
                                                // Keyboard path (#249): focusable surface; arrow keys
                                                // move / Shift+arrows resize the crop rectangle.
                                                role={`application`}
                                                tabIndex={0}
                                                aria-label={t.imageEdit.cropLabel}
                                                onKeyDown={handleCropKeyDown}
                                                onPointerDown={handleCropPointerDown}
                                                onPointerMove={handleCropPointerMove}
                                                onPointerUp={handleCropPointerUp}
                                                onPointerCancel={handleCropPointerCancel}
                                                onLostPointerCapture={handleCropPointerCancel}
                                                data-testid={`crop-overlay`}
                                            />
                                        </>
                                    );
                                })()}
                        </div>
                    </>
                )}
            </div>

            {/* ----------------------------------------------------------------
                Right editing sidebar (#103) — category icons act as TABS; the
                panel below adapts per tab. Docked (shrinks the image) and shown
                directly. Editable items only; approved images stay view-only.

                TOUCH-TARGET DENSITY EXEMPTION (#251) — the sidebar is a dense,
                pointer-primary control surface: per-layer rows pack a select, a
                black/blur toggle and a destructive delete side by side, and the
                tool/tab strips sit shoulder-to-shoulder. Growing these to the 44px
                standalone minimum would overlap and steal clicks from neighbours
                (the same rationale as the library-wide dense-control exemption in
                react/CLAUDE.md → "Touch-target density exemption"). The buttons
                here are DELIBERATELY sub-44px: kind toggles/deletes `size-5`/`h-5`
                (20px), tool + selector controls `h-6` (24px), action buttons `h-7`
                (28px). They stay keyboard-focusable with visible focus rings and
                meet the WCAG 2.5.8 AA target-spacing exception via the `gap-*`
                between adjacent controls — not by omission.
            ---------------------------------------------------------------- */}
            {editorOpen && (
                <aside
                    className={`flex w-[300px] max-w-[80%] shrink-0 flex-col border-l border-border/60 bg-background text-foreground shadow-xl`}
                    onKeyDown={stopArrowKeys}
                    aria-label={t.imageEdit.editMenuLabel}
                    data-testid={`editor-sidebar`}
                >
                    <Tabs
                        value={activeTab}
                        onValueChange={(v) => setActiveTab(v as EditorTab)}
                        className={`flex min-h-0 flex-1 flex-col gap-0`}
                    >
                        {/* Header: category tabs + close */}
                        <div className={`flex items-center gap-2 border-b border-border/60 p-2`}>
                            <TabsList className={`flex h-9 flex-1`} data-testid={`editor-tabs`}>
                                <TabsTrigger
                                    value={`adjustments`}
                                    className={`flex-1`}
                                    aria-label={t.imageEdit.toolAdjustments}
                                >
                                    <LuSlidersHorizontal className={`size-4`} />
                                </TabsTrigger>
                                <TabsTrigger
                                    value={`rotate`}
                                    className={`flex-1`}
                                    aria-label={t.imageEdit.toolStraighten}
                                >
                                    <LuSettings2 className={`size-4`} />
                                </TabsTrigger>
                                <TabsTrigger
                                    value={`censor`}
                                    className={`flex-1`}
                                    aria-label={t.imageEdit.toolCensor}
                                >
                                    <LuEyeOff className={`size-4`} />
                                </TabsTrigger>
                                <TabsTrigger
                                    value={`spot`}
                                    className={`flex-1`}
                                    aria-label={t.imageEdit.toolSpot}
                                    data-testid={`tab-spot`}
                                >
                                    <LuBandage className={`size-4`} />
                                </TabsTrigger>
                            </TabsList>
                        </div>

                        {/* Panel body — per-tab editing components. Edits live in
                            `edits` state, so switching tabs keeps every prior
                            tool's edit rendered on the canvas (#104). */}
                        <div className={`min-h-0 flex-1 overflow-y-auto`}>
                            <TabsContent value={`adjustments`} className={`mt-0`}>
                                <AdjustmentsPanel
                                    edits={edits}
                                    curvesValue={curvesValue}
                                    histogram={histogram}
                                    curvesStrings={curvesStrings}
                                    onUpdate={updateEdits}
                                    onCurvesChange={handleCurvesChange}
                                    t={t.imageEdit}
                                />
                            </TabsContent>
                            <TabsContent value={`rotate`} className={`mt-0`}>
                                <StraightenPanel
                                    edits={edits}
                                    onRotationChange={setRotation}
                                    onAuto={autoStraighten}
                                    aspectLabelValue={cropAspect.label}
                                    onAspect={applyAspect}
                                    onResetCrop={resetCrop}
                                    cropActive={!isFullCrop(edits.crop)}
                                    t={t.imageEdit}
                                />
                            </TabsContent>
                            <TabsContent value={`censor`} className={`mt-0`}>
                                <CensorPanel
                                    edits={edits}
                                    censorKind={censorKind}
                                    onKindChange={setCensorKind}
                                    onRemoveRegion={removeCensorRegion}
                                    selectedIdx={selectedRegionIdx}
                                    onSelectRegion={selectRegion}
                                    censorTool={censorTool}
                                    onToolChange={setCensorTool}
                                    brushRadius={brushRadius}
                                    onBrushRadiusChange={setBrushRadius}
                                    brushFeather={brushFeather}
                                    onBrushFeatherChange={setBrushFeather}
                                    imageWidth={imgDimensions?.width ?? 0}
                                    onRemoveStroke={removeBrushStroke}
                                    onToggleStrokeKind={toggleStrokeKind}
                                    selectedStrokeIdx={selectedStrokeIdx}
                                    onSelectStroke={selectStroke}
                                    blurValue={(() => {
                                        const r =
                                            selectedRegionIdx != null
                                                ? (edits.censor_regions ?? [])[selectedRegionIdx]
                                                : null;
                                        return r?.kind === `blur`
                                            ? r.blur_strength ?? BLUR_DEFAULT_STRENGTH
                                            : blurStrength;
                                    })()}
                                    onBlurChange={setRegionBlur}
                                    showBlur={
                                        censorKind === `blur` ||
                                        (selectedRegionIdx != null &&
                                            (edits.censor_regions ?? [])[selectedRegionIdx]?.kind ===
                                                `blur`)
                                    }
                                    t={t.imageEdit}
                                />
                            </TabsContent>
                            <TabsContent value={`spot`} className={`mt-0`}>
                                <div className={`flex flex-col gap-2 p-2`} data-testid={`spot-panel`}>
                                    <p className={`text-[11px] leading-snug text-muted-foreground`}>
                                        {t.imageEdit.spotHint}
                                    </p>
                                    {/* Heal (seamless) vs Clone (direct copy) */}
                                    <div className={`flex gap-1`}>
                                        <Button
                                            variant={spotKind === `heal` ? `default` : `outline`}
                                            size={`sm`}
                                            className={`h-6 flex-1 px-2 text-xs`}
                                            onClick={() => setSpotKind(`heal`)}
                                            aria-pressed={spotKind === `heal`}
                                            data-testid={`spot-kind-heal`}
                                        >
                                            {t.imageEdit.spotHeal}
                                        </Button>
                                        <Button
                                            variant={spotKind === `clone` ? `default` : `outline`}
                                            size={`sm`}
                                            className={`h-6 flex-1 px-2 text-xs`}
                                            onClick={() => setSpotKind(`clone`)}
                                            aria-pressed={spotKind === `clone`}
                                            data-testid={`spot-kind-clone`}
                                        >
                                            {t.imageEdit.spotClone}
                                        </Button>
                                    </div>

                                    {/* Visualize spots — view-only high-pass to reveal dust (#157) */}
                                    <Button
                                        variant={visualizeSpots ? `default` : `outline`}
                                        size={`sm`}
                                        className={`h-7 justify-start gap-1.5 text-xs`}
                                        onClick={() => setVisualizeSpots((v) => !v)}
                                        aria-pressed={visualizeSpots}
                                        data-testid={`spot-visualize`}
                                    >
                                        {visualizeSpots ? (
                                            <LuEye className={`size-3.5`} />
                                        ) : (
                                            <LuEyeOff className={`size-3.5`} />
                                        )}
                                        {t.imageEdit.spotVisualize}
                                    </Button>

                                    {/* Lightroom-style "Visualize spots" contrast slider — drag
                                        up to reveal fainter dust; changing it enables the view. */}
                                    <div data-testid={`spot-visualize-amount`}>
                                        <SliderField
                                            label={t.imageEdit.spotVisualizeAmount}
                                            value={visualizeAmount}
                                            onChange={(v) => {
                                                setVisualizeAmount(v);
                                                setVisualizeSpots(true);
                                            }}
                                            min={0}
                                            max={1}
                                            step={0.02}
                                            resetValue={0.5}
                                            format={(v) => `${Math.round(v * 100)}%`}
                                        />
                                    </div>

                                    {/* Auto-detect dust / lens spots (#157) */}
                                    <Button
                                        variant={`outline`}
                                        size={`sm`}
                                        className={`h-7 justify-start gap-1.5 text-xs`}
                                        onClick={autoDetectSpots}
                                        disabled={detectingSpots}
                                        aria-busy={detectingSpots}
                                        data-testid={`spot-autodetect`}
                                    >
                                        {detectingSpots ? (
                                            <LuLoaderCircle className={`size-3.5 animate-spin`} />
                                        ) : (
                                            <LuWandSparkles className={`size-3.5`} />
                                        )}
                                        {t.imageEdit.spotAutoDetect}
                                    </Button>

                                    {/* Size + feather — same Lightroom-style SliderField (label +
                                        scrubbable/editable value on top) as the tone sliders. */}
                                    <div className={`flex flex-col gap-2.5`}>
                                        <SliderField
                                            label={t.imageEdit.brushSize}
                                            value={spotRadius}
                                            onChange={setSpotRadius}
                                            min={0.004}
                                            max={0.12}
                                            step={0.002}
                                            resetValue={DEFAULT_SPOT_RADIUS}
                                            format={(v) => `${Math.round(v * (imgDimensions?.width ?? 0))}px`}
                                        />
                                        <SliderField
                                            label={t.imageEdit.brushFeather}
                                            value={spotFeather}
                                            onChange={setSpotFeather}
                                            min={0}
                                            max={1}
                                            step={0.05}
                                            resetValue={DEFAULT_SPOT_FEATHER}
                                            format={(v) => `${Math.round(v * 100)}%`}
                                        />
                                    </div>

                                    {/* Committed spots — deletable + per-spot kind toggle */}
                                    {(edits.heal_spots ?? []).length > 0 && (
                                        <div className={`flex flex-col gap-0.5`}>
                                            <span className={`text-[10px] font-medium uppercase tracking-wide text-muted-foreground`}>
                                                {t.imageEdit.spotsLabel}
                                            </span>
                                            {(edits.heal_spots ?? []).map((spot, idx) => (
                                                <div
                                                    key={idx}
                                                    className={`flex items-center gap-2 rounded text-xs text-foreground/70`}
                                                    data-testid={`spot-row`}
                                                >
                                                    <span className={`min-w-0 flex-1 truncate px-1 py-0.5`}>
                                                        {spot.kind === `clone`
                                                            ? t.imageEdit.spotClone
                                                            : t.imageEdit.spotHeal}{` `}
                                                        {(spot.target[0] * 100).toFixed(0)}%,{` `}
                                                        {(spot.target[1] * 100).toFixed(0)}% ·{` `}
                                                        {(spot.radius * 100).toFixed(1)}%
                                                    </span>
                                                    <Button
                                                        variant={`outline`}
                                                        size={`sm`}
                                                        className={`h-5 shrink-0 px-1.5 text-[10px]`}
                                                        onClick={() => toggleHealSpotKind(idx)}
                                                        aria-label={t.imageEdit.toggleKind}
                                                        title={t.imageEdit.toggleKind}
                                                        data-testid={`spot-kind-toggle`}
                                                    >
                                                        {spot.kind === `clone`
                                                            ? t.imageEdit.spotClone
                                                            : t.imageEdit.spotHeal}
                                                    </Button>
                                                    <Button
                                                        variant={`ghost`}
                                                        size={`icon`}
                                                        className={`size-5 text-destructive hover:bg-destructive/10`}
                                                        onClick={() => removeHealSpot(idx)}
                                                        aria-label={t.imageEdit.censorRemove}
                                                        data-testid={`spot-remove`}
                                                    >
                                                        <LuTrash2 className={`size-3`} />
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </TabsContent>
                        </div>

                        {/* Footer: zoom controls + view/edit reset + client-side export (#107/#250) */}
                        <div className={`flex flex-wrap items-center gap-1 border-t border-border/60 p-2`}>
                            <Button
                                variant={`ghost`}
                                size={`icon`}
                                className={`size-8 shrink-0`}
                                onClick={zoomOut}
                                aria-label={t.imageEdit.zoomOut}
                                title={t.imageEdit.zoomOut}
                                data-testid={`zoom-out`}
                            >
                                <LuZoomOut className={`size-3.5`} />
                            </Button>
                            <Button
                                variant={`ghost`}
                                size={`icon`}
                                className={`size-8 shrink-0`}
                                onClick={zoomIn}
                                aria-label={t.imageEdit.zoomIn}
                                title={t.imageEdit.zoomIn}
                                data-testid={`zoom-in`}
                            >
                                <LuZoomIn className={`size-3.5`} />
                            </Button>
                            <Button
                                variant={`ghost`}
                                size={`sm`}
                                className={`min-w-0 gap-1.5`}
                                onClick={resetZoom}
                            >
                                <LuSearch className={`size-3.5 shrink-0`} />
                                <span className={`truncate`}>{t.imageEdit.resetZoom}</span>
                            </Button>
                            <Button
                                variant={`ghost`}
                                size={`sm`}
                                className={`min-w-0 gap-1.5`}
                                onClick={exportImage}
                                disabled={exporting}
                                aria-busy={exporting}
                                data-testid={`export-image`}
                            >
                                {exporting ? (
                                    <LuLoaderCircle className={`size-3.5 shrink-0 animate-spin`} />
                                ) : (
                                    <LuDownload className={`size-3.5 shrink-0`} />
                                )}
                                <span className={`truncate`}>{t.imageEdit.exportImage}</span>
                            </Button>
                            <Button
                                variant={`ghost`}
                                size={`sm`}
                                className={`min-w-0 gap-1.5 text-muted-foreground`}
                                onClick={resetEdits}
                            >
                                <LuRotateCcw className={`size-3.5 shrink-0`} />
                                <span className={`truncate`}>{t.imageEdit.resetEdits}</span>
                            </Button>
                        </div>
                    </Tabs>
                </aside>
            )}
        </div>
    );
});

ImageEditorImpl.displayName = `ImageEditor`;

export default ImageEditorImpl;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

// ---- Censor tool panel ----

interface CensorPanelProps {
    edits: ImageEdits;
    censorKind: `black` | `blur`;
    onKindChange: (k: `black` | `blur`) => void;
    onRemoveRegion: (idx: number) => void;
    /** Index of the layer currently selected on the canvas (#94/#101). */
    selectedIdx: number | null;
    /** Select a layer from the list — surfaces it on the canvas (#101). */
    onSelectRegion: (idx: number) => void;
    /** Censor tool: rectangle layers or the freehand brush (#106). */
    censorTool: `rect` | `brush`;
    onToolChange: (tool: `rect` | `brush`) => void;
    brushRadius: number;
    onBrushRadiusChange: (v: number) => void;
    brushFeather: number;
    onBrushFeatherChange: (v: number) => void;
    /** Image width (px) to display the brush size in pixels, not percent (#129). */
    imageWidth: number;
    onRemoveStroke: (idx: number) => void;
    /** Flip a brush stroke between black and blur after drawing (#168). */
    onToggleStrokeKind: (idx: number) => void;
    /** Index of the brush stroke selected from its list row (#146). */
    selectedStrokeIdx: number | null;
    /** Select a brush stroke from its list row so Delete can remove it (#146). */
    onSelectStroke: (idx: number) => void;
    /** Adjustable blur strength (#121). */
    blurValue: number;
    onBlurChange: (v: number) => void;
    showBlur: boolean;
    t: {
        censorBlack: string;
        censorBlur: string;
        toggleKind: string;
        censorRemove: string;
        censorRegionsLabel: string;
        toolRect: string;
        toolBrush: string;
        brushSize: string;
        brushFeather: string;
        brushStrokesLabel: string;
        blurStrength: string;
    };
}

const CensorPanel = ({
    edits,
    censorKind,
    onKindChange,
    onRemoveRegion,
    selectedIdx,
    onSelectRegion,
    censorTool,
    onToolChange,
    brushRadius,
    onBrushRadiusChange,
    brushFeather,
    onBrushFeatherChange,
    imageWidth,
    onRemoveStroke,
    onToggleStrokeKind,
    selectedStrokeIdx,
    onSelectStroke,
    blurValue,
    onBlurChange,
    showBlur,
    t,
}: CensorPanelProps) => {
    const regions = edits.censor_regions ?? [];
    const strokes = edits.brush_strokes ?? [];
    return (
        <div className={`flex flex-col gap-1.5 px-3 py-2`}>
            {/* Tool selector: rectangle layers vs the freehand brush (#106) */}
            <div className={`flex gap-1`} role={`group`} aria-label={t.toolRect + ` / ` + t.toolBrush}>
                <Button
                    variant={censorTool === `rect` ? `default` : `outline`}
                    size={`sm`}
                    className={`h-6 flex-1 px-2 text-xs`}
                    onClick={() => onToolChange(`rect`)}
                    aria-pressed={censorTool === `rect`}
                    data-testid={`censor-tool-rect`}
                >
                    {t.toolRect}
                </Button>
                <Button
                    variant={censorTool === `brush` ? `default` : `outline`}
                    size={`sm`}
                    className={`h-6 flex-1 px-2 text-xs`}
                    onClick={() => onToolChange(`brush`)}
                    aria-pressed={censorTool === `brush`}
                    data-testid={`censor-tool-brush`}
                >
                    {t.toolBrush}
                </Button>
            </div>

            {/* Kind selector */}
            <div className={`flex gap-1`}>
                <Button
                    variant={censorKind === `black` ? `default` : `outline`}
                    size={`sm`}
                    className={`h-6 px-2 text-xs`}
                    onClick={() => onKindChange(`black`)}
                    aria-pressed={censorKind === `black`}
                >
                    {t.censorBlack}
                </Button>
                <Button
                    variant={censorKind === `blur` ? `default` : `outline`}
                    size={`sm`}
                    className={`h-6 px-2 text-xs`}
                    onClick={() => onKindChange(`blur`)}
                    aria-pressed={censorKind === `blur`}
                >
                    {t.censorBlur}
                </Button>
            </div>

            {/* Adjustable blur strength (#121/#160) — exposed in PIXELS, adjustable
                in 1-px steps (not coarse 5% steps). `blur_strength` stays the stored
                fraction; we convert px ⇄ fraction via the same mapping the renderer
                uses. Falls back to a fine 1%-step percent slider before the image
                dimensions are known. */}
            {showBlur &&
                (imageWidth > 0
                    ? (() => {
                          const span = BLUR_MAX_FRAC * imageWidth; // px at strength 1
                          const maxPx = Math.max(1, Math.round(span));
                          const px = blurRadiusPx(blurValue, imageWidth);
                          // Same scrubbable/editable SliderField as the tone + spot sliders
                          // (#255); the value field reads/writes PIXELS, converted to the
                          // stored blur fraction on change.
                          return (
                              <SliderField
                                  label={t.blurStrength}
                                  value={px}
                                  min={1}
                                  max={maxPx}
                                  step={1}
                                  resetValue={blurRadiusPx(BLUR_DEFAULT_STRENGTH, imageWidth)}
                                  format={(v) => `${Math.round(v)}px`}
                                  onChange={(v) => onBlurChange(Math.max(0, Math.min(1, v / span)))}
                              />
                          );
                      })()
                    : (
                          <SliderField
                              label={t.blurStrength}
                              value={blurValue}
                              min={0}
                              max={1}
                              step={0.01}
                              resetValue={BLUR_DEFAULT_STRENGTH}
                              format={(v) => `${Math.round(v * 100)}%`}
                              onChange={(v) => onBlurChange(v)}
                          />
                      ))}

            {/* Brush size + feather sliders (brush tool only, #106) — the same scrubbable /
                click-editable SliderField as the tone + spot sliders (#255). Size reads out
                in PIXELS of the image (#129), feather as a percent. */}
            {censorTool === `brush` && (
                <div className={`flex flex-col gap-2.5`}>
                    <SliderField
                        label={t.brushSize}
                        value={brushRadius}
                        min={0.01}
                        max={0.25}
                        step={0.005}
                        resetValue={DEFAULT_BRUSH_RADIUS}
                        format={(v) => `${Math.round(v * imageWidth)}px`}
                        onChange={(v) => onBrushRadiusChange(v)}
                    />
                    <SliderField
                        label={t.brushFeather}
                        value={brushFeather}
                        min={0}
                        max={1}
                        step={0.05}
                        resetValue={DEFAULT_BRUSH_FEATHER}
                        format={(v) => `${Math.round(v * 100)}%`}
                        onChange={(v) => onBrushFeatherChange(v)}
                    />
                </div>
            )}

            {/* Brush strokes — click a row to select it (so Delete removes it, #146) */}
            {strokes.length > 0 && (
                <div className={`flex flex-col gap-0.5`}>
                    <span className={`text-[10px] font-medium uppercase tracking-wide text-muted-foreground`}>
                        {t.brushStrokesLabel}
                    </span>
                    {strokes.map((stroke, idx) => {
                        const selected = selectedStrokeIdx === idx;
                        return (
                            <div
                                key={idx}
                                className={cn(
                                    `flex items-center gap-2 rounded text-xs`,
                                    selected ? `bg-accent text-foreground` : `text-foreground/70`,
                                )}
                                data-testid={`brush-stroke-row`}
                                data-selected={selected ? `true` : `false`}
                            >
                                <Button
                                    type={`button`}
                                    variant={`ghost`}
                                    onClick={() => onSelectStroke(idx)}
                                    aria-pressed={selected}
                                    className={`h-auto min-w-0 flex-1 justify-start rounded px-1 py-0.5 text-left text-xs font-normal`}
                                >
                                    <span className={`min-w-0 truncate`}>
                                        {stroke.kind === `blur` ? t.censorBlur : t.censorBlack} ·{` `}
                                        {stroke.points.length}pt ·{` `}
                                        {(stroke.radius * 100).toFixed(0)}%
                                    </span>
                                </Button>
                                {/* Flip this stroke between black ↔ blur after drawing (#168). */}
                                <Button
                                    variant={`outline`}
                                    size={`sm`}
                                    className={`h-5 shrink-0 px-1.5 text-[10px]`}
                                    onClick={() => onToggleStrokeKind(idx)}
                                    aria-label={t.toggleKind}
                                    title={t.toggleKind}
                                    data-testid={`stroke-kind-toggle`}
                                >
                                    {stroke.kind === `blur` ? t.censorBlur : t.censorBlack}
                                </Button>
                                <Button
                                    variant={`ghost`}
                                    size={`icon`}
                                    className={`size-5 text-destructive hover:bg-destructive/10`}
                                    onClick={() => onRemoveStroke(idx)}
                                    aria-label={t.censorRemove}
                                >
                                    <LuTrash2 className={`size-3`} />
                                </Button>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Existing layers — click a row to select it on the canvas (#101) */}
            {regions.length > 0 && (
                <div className={`flex flex-col gap-0.5`}>
                    <span className={`text-[10px] font-medium uppercase tracking-wide text-muted-foreground`}>
                        {t.censorRegionsLabel}
                    </span>
                    {regions.map((region, idx) => {
                        const selected = selectedIdx === idx;
                        return (
                            <div
                                key={idx}
                                className={cn(
                                    `flex items-center gap-2 rounded text-xs`,
                                    selected
                                        ? `bg-accent text-foreground`
                                        : `text-foreground/70`,
                                )}
                            >
                                <Button
                                    type={`button`}
                                    variant={`ghost`}
                                    onClick={() => onSelectRegion(idx)}
                                    aria-pressed={selected}
                                    data-testid={`censor-region-row`}
                                    className={`h-auto min-w-0 flex-1 justify-start rounded px-1 py-0.5 text-left text-xs font-normal`}
                                >
                                    <span className={`min-w-0 truncate`}>
                                        {region.kind === `blur` ? t.censorBlur : t.censorBlack}{` `}
                                        {(region.x * 100).toFixed(0)}%,{` `}
                                        {(region.y * 100).toFixed(0)}%{` `}
                                        {(region.w * 100).toFixed(0)}×{(region.h * 100).toFixed(0)}%
                                        {region.rotation_deg
                                            ? ` ${Math.round(region.rotation_deg)}°`
                                            : ``}
                                    </span>
                                </Button>
                                <Button
                                    variant={`ghost`}
                                    size={`icon`}
                                    className={`size-5 text-destructive hover:bg-destructive/10`}
                                    onClick={() => onRemoveRegion(idx)}
                                    aria-label={t.censorRemove}
                                >
                                    <LuTrash2 className={`size-3`} />
                                </Button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

// ---- Straighten tool panel ----

/** Crop-frame rule-of-thirds / fine grid drawn inside the crop rectangle (#110).
 *  `zoom` counter-scales the line thickness + shadow so the grid stays a constant
 *  on-screen weight at any zoom (the grid lives inside the scaled canvas wrapper). */
const CropGrid = ({ fine, zoom }: { fine: boolean; zoom: number }) => {
    const n = fine ? 8 : 3;
    const lines = [];
    // 1px line + subtle dark halo, divided by zoom → constant on screen.
    const halo = `0 0 ${1.5 / zoom}px ${0.5 / zoom}px rgba(0,0,0,0.85)`;
    for (let i = 1; i < n; i++) {
        const p = (i / n) * 100;
        lines.push(
            <div
                key={`v${i}`}
                className={`absolute inset-y-0 bg-white/80`}
                /* inline style: runtime grid-line position + /zoom thickness */
                style={{ left: `${p}%`, width: `${1 / zoom}px`, boxShadow: halo }}
            />,
        );
        lines.push(
            <div
                key={`h${i}`}
                className={`absolute inset-x-0 bg-white/80`}
                /* inline style: runtime grid-line position + /zoom thickness */
                style={{ top: `${p}%`, height: `${1 / zoom}px`, boxShadow: halo }}
            />,
        );
    }
    return (
        <div
            className={`pointer-events-none absolute inset-0`}
            data-testid={`crop-grid`}
            data-fine={fine ? `true` : `false`}
        >
            {lines}
        </div>
    );
}

interface StraightenAspectStrings {
    cropLabel: string;
    aspectLabel: string;
    aspectFree: string;
    aspectOriginal: string;
    aspectSearch: string;
    aspectEmpty: string;
    aspectCustomLabel: string;
    cropWidthAria: string;
    cropHeightAria: string;
    resetCrop: string;
}

/** Aspect-ratio control: quick buttons + a searchable dropdown + custom W:H inputs (#110). */
const AspectControl = ({
    aspectLabelValue,
    onAspect,
    onResetCrop,
    cropActive,
    t,
}: {
    aspectLabelValue: string;
    onAspect: (label: string, w: number | null, h: number | null) => void;
    onResetCrop: () => void;
    cropActive: boolean;
    t: StraightenAspectStrings;
}) => {
    const [open, setOpen] = useState(false);
    const [cw, setCw] = useState(``);
    const [ch, setCh] = useState(``);

    const localize = (label: string) =>
        label === `Free` ? t.aspectFree : label === `Original` ? t.aspectOriginal : label;

    const applyCustom = () => {
        const w = parseFloat(cw);
        const h = parseFloat(ch);
        if (w > 0 && h > 0) onAspect(`${w}:${h}`, w, h);
    };

    // Pick a preset — also FILL the custom W:H input fields (#110), or clear them
    // for Free / Original (which have no fixed numeric ratio).
    const pick = (label: string, w: number | null, h: number | null) => {
        if (w && h && w > 0 && h > 0) {
            setCw(String(w));
            setCh(String(h));
        } else {
            setCw(``);
            setCh(``);
        }
        onAspect(label, w, h);
    };

    // The quick-access presets shown as buttons (the rest live in the dropdown).
    const quick = ASPECT_PRESETS.filter((p) =>
        [`Free`, `Original`, `1:1`, `3:2`, `4:3`, `16:9`].includes(p.label),
    );

    return (
        <div className={`flex flex-col gap-2 border-t border-border/60 pt-3`}>
            <div className={`flex items-center justify-between`}>
                <span className={`text-[10px] font-medium uppercase tracking-wide text-muted-foreground`}>
                    {t.aspectLabel}
                </span>
                <Button
                    variant={`ghost`}
                    size={`sm`}
                    className={`h-6 gap-1 px-1.5 text-[11px] text-muted-foreground`}
                    onClick={onResetCrop}
                    disabled={!cropActive}
                    aria-label={t.resetCrop}
                >
                    <LuRotateCcw className={`size-3`} />
                    {t.resetCrop}
                </Button>
            </div>

            {/* Quick aspect buttons */}
            <div className={`flex flex-wrap gap-1`}>
                {quick.map((p) => (
                    <Button
                        key={p.label}
                        variant={aspectLabelValue === p.label ? `default` : `outline`}
                        size={`sm`}
                        className={`h-6 px-2 text-[11px]`}
                        onClick={() => pick(p.label, p.w, p.h)}
                        aria-pressed={aspectLabelValue === p.label}
                        data-testid={`aspect-button`}
                        data-aspect={p.label}
                    >
                        {localize(p.label)}
                    </Button>
                ))}
            </div>

            {/* Searchable dropdown with every preset */}
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button
                        variant={`outline`}
                        size={`sm`}
                        role={`combobox`}
                        aria-expanded={open}
                        className={`h-7 justify-between gap-1 text-xs`}
                        data-testid={`aspect-dropdown-trigger`}
                    >
                        <span className={`truncate`}>{localize(aspectLabelValue)}</span>
                        <LuChevronsUpDown className={`size-3.5 shrink-0 opacity-50`} />
                    </Button>
                </PopoverTrigger>
                <PopoverContent className={`w-[220px] p-0`} align={`start`}>
                    <Command>
                        <CommandInput placeholder={t.aspectSearch} className={`h-8 text-xs`} />
                        <CommandList>
                            <CommandEmpty>{t.aspectEmpty}</CommandEmpty>
                            <CommandGroup>
                                {ASPECT_PRESETS.map((p) => (
                                    <CommandItem
                                        key={p.label}
                                        value={p.label}
                                        onSelect={() => {
                                            pick(p.label, p.w, p.h);
                                            setOpen(false);
                                        }}
                                        data-testid={`aspect-option`}
                                        className={`text-xs`}
                                    >
                                        {localize(p.label)}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>

            {/* Custom W:H inputs — typing a ratio reshapes the frame */}
            <div className={`flex items-center gap-1.5`}>
                <span className={`text-[10px] uppercase tracking-wide text-muted-foreground`}>
                    {t.aspectCustomLabel}
                </span>
                <Input
                    type={`number`}
                    min={0}
                    step={`any`}
                    value={cw}
                    onChange={(e) => setCw(e.target.value)}
                    onBlur={applyCustom}
                    onKeyDown={(e) => e.key === `Enter` && applyCustom()}
                    aria-label={t.cropWidthAria}
                    data-testid={`aspect-w`}
                    className={`h-6 w-12 px-1 text-xs tabular-nums`}
                />
                <span className={`text-xs text-muted-foreground`}>:</span>
                <Input
                    type={`number`}
                    min={0}
                    step={`any`}
                    value={ch}
                    onChange={(e) => setCh(e.target.value)}
                    onBlur={applyCustom}
                    onKeyDown={(e) => e.key === `Enter` && applyCustom()}
                    aria-label={t.cropHeightAria}
                    data-testid={`aspect-h`}
                    className={`h-6 w-12 px-1 text-xs tabular-nums`}
                />
            </div>
        </div>
    );
}

interface StraightenPanelProps {
    edits: ImageEdits;
    onRotationChange: (deg: number) => void;
    onAuto: () => void;
    aspectLabelValue: string;
    onAspect: (label: string, w: number | null, h: number | null) => void;
    onResetCrop: () => void;
    cropActive: boolean;
    t: {
        rotationLabel: string;
        autoStraighten: string;
        resetRotation: string;
    } & StraightenAspectStrings;
}

const StraightenPanel = ({
    edits,
    onRotationChange,
    onAuto,
    aspectLabelValue,
    onAspect,
    onResetCrop,
    cropActive,
    t,
}: StraightenPanelProps) => {
    const deg = edits.rotation_deg ?? 0;
    return (
        <div className={`flex flex-col gap-3 px-3 py-3`}>
            {/* Auto-straighten + reset — Lightroom layout */}
            <div className={`flex items-center gap-1.5`}>
                <Button
                    variant={`outline`}
                    size={`sm`}
                    className={`h-7 flex-1 gap-1.5`}
                    onClick={onAuto}
                    data-testid={`auto-straighten`}
                >
                    <LuWandSparkles className={`size-3.5`} />
                    {t.autoStraighten}
                </Button>
                <Button
                    variant={`ghost`}
                    size={`sm`}
                    className={`h-7 gap-1.5 text-muted-foreground`}
                    onClick={() => onRotationChange(0)}
                    disabled={deg === 0}
                    aria-label={t.resetRotation}
                >
                    <LuRotateCcw className={`size-3.5`} />
                </Button>
            </div>

            {/* Angle slider — same scrubbable / click-editable SliderField as the tone,
                spot, and censor sliders (#255); the value field reads out in degrees. */}
            <SliderField
                label={t.rotationLabel}
                value={deg}
                min={-45}
                max={45}
                step={0.1}
                resetValue={0}
                format={(v) => `${v.toFixed(1)}°`}
                onChange={(v) => onRotationChange(v)}
            />

            {/* Crop aspect controls (#110) */}
            <AspectControl
                aspectLabelValue={aspectLabelValue}
                onAspect={onAspect}
                onResetCrop={onResetCrop}
                cropActive={cropActive}
                t={t}
            />
        </div>
    );
}

// ---- Adjustments tool panel ----

interface AdjustmentsPanelProps {
    edits: ImageEdits;
    curvesValue: ColorCurvesValue;
    histogram: ColorCurvesHistogram | null;
    curvesStrings: ReturnType<typeof buildCurvesStrings>;
    onUpdate: (patch: Partial<ImageEdits>) => void;
    onCurvesChange: (cv: ColorCurvesValue) => void;
    t: {
        exposureLabel: string;
        contrastLabel: string;
        saturationLabel: string;
    };
}

const buildCurvesStrings = (
    te: {
        curvesChannelRgb: string;
        curvesChannelRed: string;
        curvesChannelGreen: string;
        curvesChannelBlue: string;
        curvesResetChannel: string;
        curvesResetAll: string;
        curvesAddPoint: string;
        curvesEditorAriaLabel: string;
        curvesPointAriaLabel: string;
    },
) => {
    return {
        channelRgb: te.curvesChannelRgb,
        channelRed: te.curvesChannelRed,
        channelGreen: te.curvesChannelGreen,
        channelBlue: te.curvesChannelBlue,
        resetChannel: te.curvesResetChannel,
        resetAll: te.curvesResetAll,
        addPoint: te.curvesAddPoint,
        editorAriaLabel: te.curvesEditorAriaLabel,
        // `ColorCurves` expects a function so it can interpolate the point index/total;
        // ImageEditorStrings stays a flat string bundle, so the localized template carries
        // `{index}` / `{total}` placeholders that we fill here (#253).
        pointAriaLabel: (index: number, total: number) =>
            te.curvesPointAriaLabel
                .replace(`{index}`, String(index + 1))
                .replace(`{total}`, String(total)),
    };
}

/** Signed 2-decimal tone-value format (e.g. `+0.30`, `-0.15`). */
const toneFormat = (v: number): string => `${v >= 0 ? `+` : ``}${v.toFixed(2)}`;

const AdjustmentsPanel = ({
    edits,
    curvesValue,
    histogram,
    curvesStrings,
    onUpdate,
    onCurvesChange,
    t,
}: AdjustmentsPanelProps) => {
    return (
        <div className={`flex flex-col gap-3 px-3 py-2`}>
            {/* ColorCurves diagram on top */}
            <div className={`flex justify-center`}>
                <ColorCurves
                    value={curvesValue}
                    onChange={onCurvesChange}
                    histogram={histogram ?? undefined}
                    strings={curvesStrings}
                    size={200}
                    className={`max-w-none`}
                />
            </div>

            {/* Tone sliders below — Lightroom-style: label + scrubbable/editable value
                on top, a full-width slider beneath (#SliderField). */}
            <div className={`flex flex-col gap-2.5`}>
                <SliderField
                    label={t.exposureLabel}
                    value={edits.exposure ?? 0}
                    onChange={(v) => onUpdate({ exposure: v })}
                    min={-1}
                    max={1}
                    step={0.01}
                    resetValue={0}
                    format={toneFormat}
                />
                <SliderField
                    label={t.contrastLabel}
                    value={edits.contrast ?? 0}
                    onChange={(v) => onUpdate({ contrast: v })}
                    min={-1}
                    max={1}
                    step={0.01}
                    resetValue={0}
                    format={toneFormat}
                />
                <SliderField
                    label={t.saturationLabel}
                    value={edits.saturation ?? 0}
                    onChange={(v) => onUpdate({ saturation: v })}
                    min={-1}
                    max={1}
                    step={0.01}
                    resetValue={0}
                    format={toneFormat}
                />
            </div>
        </div>
    );
}

// Re-export buildCurvesStrings so AdjustmentsPanelProps can reference it
// (the type above uses ReturnType<typeof buildCurvesStrings>, which is fine
// since buildCurvesStrings is defined before AdjustmentsPanelProps uses it via
// the return type helper).
export { buildCurvesStrings };
