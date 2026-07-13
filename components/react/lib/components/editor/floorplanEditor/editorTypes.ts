/** UI-facing editor types: tools, the live interaction state machine, hit
 *  targets and the component props. The persisted document model lives in
 *  {@link ./types} — everything here is transient session state. */

import type {
    CustomElementDefinition,
    FloorplanChange,
    FloorplanDocument,
    Vec2,
    WallAnchor
} from "./types";
import type { Viewport } from "./geometry/transform";

export type ToolId =
    | `select`
    | `pan`
    | `wall`
    | `zone`
    | `stairs`
    | `door`
    | `window`
    | `fixture`
    | `calibrate`;

/** What the pointer went down on, derived from `data-fp-*` attributes. */
export type HitTarget =
    | { kind: `empty` }
    | { kind: `element`; id: string }
    | { kind: `vertex`; id: string; vertexIndex: number }
    | { kind: `opening-handle`; id: string };

export interface SnapIndicator {
    point: Vec2;
    kind: `endpoint` | `segment` | `grid`;
}

/**
 * The live gesture. `spaceHeld` deliberately lives OUTSIDE this union: while
 * Space (or the middle button) is down every tool routes into `panning` and
 * the previous state — including an in-progress draft — survives untouched.
 */
export type InteractionState =
    | { mode: `idle` }
    | {
          mode: `panning`;
          via: `tool` | `space` | `middle`;
          startClient: Vec2;
          viewportAtStart: Viewport;
      }
    | {
          mode: `maybe-drag`;
          hit: HitTarget;
          startWorld: Vec2;
          startClient: Vec2;
          ids: string[];
      }
    | { mode: `drag-elements`; ids: string[]; startWorld: Vec2; delta: Vec2 }
    | {
          mode: `drag-vertex`;
          id: string;
          vertexIndex: number;
          before: Vec2;
          current: Vec2;
          snapped: SnapIndicator | null;
      }
    | {
          mode: `drag-opening`;
          id: string;
          before: WallAnchor;
          current: WallAnchor;
      }
    | { mode: `marquee`; startWorld: Vec2; currentWorld: Vec2; additive: boolean }
    | {
          mode: `draft-polyline`;
          kind: `wall` | `zone` | `stairs`;
          vertices: Vec2[];
          cursor: Vec2 | null;
          snapped: SnapIndicator | null;
      }
    | {
          mode: `place-opening`;
          kind: `door` | `window`;
          hover: { anchor: WallAnchor; point: Vec2; valid: boolean } | null;
      }
    | { mode: `place-fixture`; ghost: Vec2 | null }
    | { mode: `calibrate`; points: Vec2[]; cursor: Vec2 | null }
    | { mode: `calibrate-input`; points: [Vec2, Vec2] };

export interface FloorplanEditorProps {
    /** The document (controlled — the editor never keeps its own copy). */
    value: FloorplanDocument;
    onChange(next: FloorplanDocument, change: FloorplanChange): void;
    /** Active level. Controlled when provided (with `onLevelChange`). */
    levelId?: string;
    onLevelChange?(levelId: string): void;
    /** Host-registered domain element kinds (rendered in palette + canvas). */
    customElements?: CustomElementDefinition[];
    /** Controlled selection (optional; internal state otherwise). */
    selectedIds?: string[];
    onSelectionChange?(ids: string[]): void;
    /**
     * Distinguishes the undo action of multiple concurrent editor instances —
     * the mows ActionManager routes an action id to its FIRST registered
     * handler, so two mounted editors must not share one id.
     */
    editorId?: string;
    readOnly?: boolean;
    className?: string;
}
