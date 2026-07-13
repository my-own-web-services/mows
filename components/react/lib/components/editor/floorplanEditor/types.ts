/**
 * Public document model for {@link FloorplanEditor} — a real floor-plan editor
 * (walls, wall-bound door/window openings, zones, stairs, fixtures, a
 * calibratable trace image, multiple storeys), not a drawing canvas. The
 * consumer owns the document (controlled component): the editor renders
 * `value` and reports every mutation through `onChange`, so persistence,
 * collaboration and versioning stay host concerns.
 *
 * All coordinates are LEVEL-LOCAL METRES, y grows downwards (SVG convention).
 * Every element carries enough vertical data (heights, base heights, sills,
 * level elevation) that a 3D view can extrude the same document without
 * re-authoring; the model deliberately mirrors the IFC core semantics
 * (IfcBuildingStorey / IfcWall / IfcOpeningElement) so an ifcJSON or FML
 * exporter is a thin mapping, not a rework.
 */

import type { ReactNode } from "react";

/** A point in level-local metres, `[x, y]`, y-down. */
export type Vec2 = [number, number];

export interface FloorplanDocument {
    /** Bumped on breaking model changes; `normalizeDocument` migrates upward. */
    schemaVersion: 1;
    levels: FloorplanLevel[];
}

/** One storey. Elements never reference across levels (except stairs targets). */
export interface FloorplanLevel {
    /** Stable id; hosts may reuse their own storey ids (e.g. a DB uuid). */
    id: string;
    name: string;
    /** Sort key for level switchers, ground floor = 0. */
    ordinal: number;
    /** Floor elevation in metres above the venue datum (3D stacking). */
    elevation: number;
    /** The trace image, at most one per level. */
    background?: BackgroundImage | null;
    elements: FloorplanElement[];
}

/**
 * Placement of the trace image. A pixel `p` maps to world space as
 * `origin + rotate(rotationDeg) · (p · metresPerPixel)` — the image bytes
 * live OUTSIDE the document; `src` is a host-resolved URL.
 */
export interface BackgroundImage {
    src: string;
    /**
     * Metres per image pixel. `null` until the operator has run the two-point
     * calibration; the editor then displays the image at a fallback width of
     * {@link DEFAULT_BACKGROUND_WIDTH_M} so it stays traceable.
     */
    metresPerPixel: number | null;
    /** World position (m) of image pixel (0,0); rotation pivots here. */
    origin: Vec2;
    /** Clockwise degrees. */
    rotationDeg: number;
    /** 0..1 render opacity. */
    opacity: number;
    /** Locked backgrounds ignore pointer interaction (calibration still works). */
    locked?: boolean;
}

interface ElementBase {
    /**
     * Client-generated uuid, stable across saves and undo/redo — openings
     * reference their wall by this id, so ids must survive round-trips.
     * Never reused across levels; cloning re-ids (see `cloneElement`).
     */
    id: string;
    label?: string | null;
    /** Any CSS colour; omit for the theme default. */
    color?: string | null;
    /** Render order; ties break by array index. */
    zOrder: number;
    /** Locked elements cannot be selected or edited on the canvas. */
    locked?: boolean;
    hidden?: boolean;
    /** JSON passenger data, round-tripped untouched. */
    props?: Record<string, unknown>;
}

/** A wall run (open polyline) or room shell (closed polygon), centreline geometry. */
export interface WallElement extends ElementBase {
    kind: `wall`;
    /** Centreline vertices, ≥ 2. */
    points: Vec2[];
    /** Closed walls include the wrap segment from the last to the first vertex. */
    closed: boolean;
    /** Metres, symmetric about the centreline. */
    thickness: number;
    /** Extrusion height in metres. */
    height: number;
    /** Metres above the level floor. */
    baseHeight: number;
}

/**
 * Where an opening sits on its wall: `offset` is METRES from the START vertex
 * of segment `segment` to the opening's CENTRE, measured along the segment.
 * Chosen over arc-length/fractions so a vertex drag only affects the two
 * adjacent segments and "0.8 m from that corner" stays 0.8 m from that corner.
 */
export interface WallAnchor {
    wallId: string;
    /** 0-based segment index; closed walls include the wrap segment. */
    segment: number;
    offset: number;
}

interface OpeningBase extends ElementBase {
    wall: WallAnchor;
    /** Metres along the wall. */
    width: number;
}

export interface DoorElement extends OpeningBase {
    kind: `door`;
    /** Leaf height in metres from the wall base. */
    height: number;
    /** Which jamb the leaf rotates about, in segment direction. */
    hinge: `start` | `end`;
    /**
     * Which side of the wall the door opens into: `left` is −90° from the
     * segment direction vector, `right` is +90° (y-down convention).
     */
    swingSide: `left` | `right`;
}

export interface WindowElement extends OpeningBase {
    kind: `window`;
    /** Sill height in metres above the wall base. */
    sillHeight: number;
    /** Glazed height in metres. */
    height: number;
}

/** A flat named region (dining area, terrace, bar …). */
export interface ZoneElement extends ElementBase {
    kind: `zone`;
    /** Polygon, ≥ 3 vertices. */
    points: Vec2[];
}

export interface StairsElement extends ElementBase {
    kind: `stairs`;
    /** Polygon footprint. */
    points: Vec2[];
    /** Ascent direction in degrees. */
    directionDeg: number;
    steps: number;
    /**
     * Level this stair leads to; the rise is DERIVED from the two levels'
     * elevations so it can never drift out of sync.
     */
    targetLevelId?: string | null;
}

/** A placed piece of furniture / equipment with a rectangular footprint. */
export interface FixtureElement extends ElementBase {
    kind: `fixture`;
    /** Footprint centre. */
    position: Vec2;
    rotationDeg: number;
    /** `[width, depth]` metres. */
    size: Vec2;
    height: number;
    baseHeight: number;
    subtype?: string;
}

/**
 * Envelope for host-registered domain elements (e.g. restaurant tables with
 * booking semantics). The `kind` union stays closed; the open axis is
 * `customKind`, matched against {@link CustomElementDefinition} registrations.
 * Elements with an unregistered `customKind` render as a placeholder and are
 * preserved byte-for-byte through edits and saves.
 */
export interface CustomElement extends ElementBase {
    kind: `custom`;
    customKind: string;
    position: Vec2;
    rotationDeg: number;
    /** `[width, depth]` metres; falls back to the definition's default. */
    size?: Vec2;
    height?: number;
    baseHeight?: number;
    /** The domain payload (required — this IS the custom element's data). */
    props: Record<string, unknown>;
}

export type FloorplanElement =
    | WallElement
    | DoorElement
    | WindowElement
    | ZoneElement
    | StairsElement
    | FixtureElement
    | CustomElement;

export type FloorplanElementKind = FloorplanElement[`kind`];
export type OpeningElement = DoorElement | WindowElement;

/** Field descriptor for the built-in inspector of a custom element kind. */
export interface CustomElementField {
    /** `props` key the field edits. */
    key: string;
    /** Already-translated label (the host owns domain wording). */
    label: string;
    input: `text` | `number` | `select` | `boolean` | `color`;
    options?: { value: string; label: string }[];
    min?: number;
    max?: number;
    step?: number;
}

/** Host registration for a domain element kind (passed via the `customElements` prop). */
export interface CustomElementDefinition<
    P extends Record<string, unknown> = Record<string, unknown>
> {
    /** Stored as `element.customKind`. */
    id: string;
    /** Already-translated palette label. */
    label: string;
    icon: ReactNode;
    defaultProps: P;
    defaultSize?: Vec2;
    minSize?: Vec2;
    /** 3D envelope defaults. */
    defaultHeight?: number;
    defaultBaseHeight?: number;
    resizable?: boolean;
    rotatable?: boolean;
    /**
     * SVG in metre coordinates centred on the element origin; the editor
     * applies the placement transform and selection chrome around it.
     */
    render(context: {
        element: CustomElement;
        props: P;
        selected: boolean;
        pxPerMetre: number;
    }): ReactNode;
    /** Declarative inspector rows … */
    inspector?: CustomElementField[];
    /** … or fully custom inspector UI. */
    renderInspector?(context: {
        element: CustomElement;
        onPatch(propsPatch: Partial<P>): void;
    }): ReactNode;
    /** Coerce/validate untrusted persisted props on document load. */
    migrateProps?(raw: unknown): P;
}

/** Delta descriptor handed to `onChange` alongside the next document. */
export type FloorplanChange =
    | {
          type: `element-add` | `element-update` | `element-remove`;
          levelId: string;
          elementIds: string[];
      }
    | { type: `background`; levelId: string }
    | { type: `level-add` | `level-update` | `level-remove`; levelId: string }
    /** Load / undo / redo — consumers should treat the document as replaced. */
    | { type: `replace` };
