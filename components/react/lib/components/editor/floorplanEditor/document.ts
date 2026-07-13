/** Document-level operations: ids, normalization on load, the wall→opening
 *  delete cascade and re-id-ing clones. Pure — every function returns new
 *  objects and never mutates its input. */

import type {
    CustomElementDefinition,
    FloorplanDocument,
    FloorplanElement,
    FloorplanLevel,
    OpeningElement,
    Vec2,
    WallElement
} from "./types";
import { clampWallOpenings, segmentCount } from "./geometry/wallGeometry";

let idCounter = 0;

/** uuid with a deterministic fallback for exotic environments. */
export const newId = (): string => {
    try {
        if (typeof crypto !== `undefined` && crypto.randomUUID) return crypto.randomUUID();
    } catch {
        /* fall through */
    }
    return `fp-${++idCounter}`;
};

/** 0.1 mm rounding — applied at the persistence boundary ONLY, never while
 *  editing, so an unedited document re-saves byte-identical. */
export const roundM = (v: number): number => Math.round(v * 1e4) / 1e4;

export const isOpening = (element: FloorplanElement): element is OpeningElement =>
    element.kind === `door` || element.kind === `window`;

export const openingsOfWall = (
    elements: readonly FloorplanElement[],
    wallId: string
): OpeningElement[] =>
    elements.filter((e): e is OpeningElement => isOpening(e) && e.wall.wallId === wallId);

export const createDocument = (levels: FloorplanLevel[] = []): FloorplanDocument => {
    return { schemaVersion: 1, levels };
};

export const createLevel = (partial: Partial<FloorplanLevel> = {}): FloorplanLevel => {
    return {
        id: partial.id ?? newId(),
        name: partial.name ?? ``,
        ordinal: partial.ordinal ?? 0,
        elevation: partial.elevation ?? 0,
        background: partial.background ?? null,
        elements: partial.elements ?? []
    };
};

const finite = (v: unknown, fallback: number): number =>
    typeof v === `number` && Number.isFinite(v) ? v : fallback;

/** Collapse consecutive duplicate vertices (< 1 mm apart). */
const dedupeVertices = (points: Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (const p of points) {
        const last = out[out.length - 1];
        if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-3) out.push(p);
    }
    return out;
};

/**
 * Bring an untrusted (persisted) document into a valid state: coerce numbers,
 * enforce minimum vertex counts, collapse degenerate segments (re-clamping the
 * wall's openings), drop openings whose wall is missing, null dangling stairs
 * targets and run `migrateProps` for registered custom kinds. Elements with an
 * UNREGISTERED `customKind` pass through untouched (round-trip safety).
 */
export const normalizeDocument = (
    document: FloorplanDocument,
    customDefinitions: readonly CustomElementDefinition[] = []
): FloorplanDocument => {
    const customById = new Map(customDefinitions.map((d) => [d.id, d]));
    const levelIds = new Set(document.levels.map((l) => l.id));

    const levels = document.levels.map((level) => {
        const kept: FloorplanElement[] = [];
        for (const element of level.elements) {
            switch (element.kind) {
                case `wall`: {
                    const points = dedupeVertices(element.points);
                    if (points.length < 2) break;
                    kept.push({
                        ...element,
                        points,
                        closed: element.closed && points.length >= 3,
                        thickness: Math.max(finite(element.thickness, 0.2), 0.01),
                        height: Math.max(finite(element.height, 2.7), 0),
                        baseHeight: finite(element.baseHeight, 0)
                    });
                    break;
                }
                case `zone`:
                case `stairs`: {
                    const points = dedupeVertices(element.points);
                    if (points.length < 3) break;
                    kept.push(
                        element.kind === `stairs`
                            ? {
                                  ...element,
                                  points,
                                  directionDeg: finite(element.directionDeg, 0),
                                  steps: Math.max(Math.round(finite(element.steps, 6)), 1),
                                  targetLevelId:
                                      element.targetLevelId && levelIds.has(element.targetLevelId)
                                          ? element.targetLevelId
                                          : null
                              }
                            : { ...element, points }
                    );
                    break;
                }
                case `door`:
                case `window`:
                    // Wall existence is checked after all walls are collected.
                    kept.push({
                        ...element,
                        width: Math.max(finite(element.width, 0.85), 0.05),
                        wall: {
                            ...element.wall,
                            segment: Math.max(Math.round(finite(element.wall.segment, 0)), 0),
                            offset: finite(element.wall.offset, 0)
                        }
                    });
                    break;
                case `fixture`:
                    kept.push({
                        ...element,
                        rotationDeg: finite(element.rotationDeg, 0),
                        size: [
                            Math.max(finite(element.size?.[0], 1), 0.05),
                            Math.max(finite(element.size?.[1], 0.6), 0.05)
                        ],
                        height: Math.max(finite(element.height, 1), 0),
                        baseHeight: finite(element.baseHeight, 0)
                    });
                    break;
                case `custom`: {
                    const definition = customById.get(element.customKind);
                    kept.push(
                        definition?.migrateProps
                            ? { ...element, props: definition.migrateProps(element.props) }
                            : element
                    );
                    break;
                }
            }
        }

        const walls = new Map(
            kept.filter((e): e is WallElement => e.kind === `wall`).map((w) => [w.id, w])
        );
        let elements = kept.filter((e) => !isOpening(e) || walls.has(e.wall.wallId));
        for (const wall of walls.values()) {
            if (segmentCount(wall) === 0) continue;
            const clamped = clampWallOpenings(wall, elements.filter(isOpening));
            const byId = new Map(clamped.map((o) => [o.id, o]));
            elements = elements.map((e) => byId.get(e.id) ?? e);
        }

        return {
            ...level,
            ordinal: finite(level.ordinal, 0),
            elevation: finite(level.elevation, 0),
            background: level.background
                ? {
                      ...level.background,
                      metresPerPixel:
                          level.background.metresPerPixel !== null &&
                          finite(level.background.metresPerPixel, 0) > 0
                              ? level.background.metresPerPixel
                              : null,
                      origin: [
                          finite(level.background.origin?.[0], 0),
                          finite(level.background.origin?.[1], 0)
                      ] as Vec2,
                      rotationDeg: finite(level.background.rotationDeg, 0),
                      opacity: Math.min(Math.max(finite(level.background.opacity, 0.35), 0), 1)
                  }
                : (level.background ?? null),
            elements
        };
    });

    return { schemaVersion: 1, levels };
};

/**
 * Remove elements by id, cascading: deleting a wall also deletes its openings.
 * Returns the surviving elements plus everything that was removed (snapshots,
 * in original order — undo re-inserts them).
 */
export const deleteElements = (
    elements: readonly FloorplanElement[],
    ids: readonly string[]
): { elements: FloorplanElement[]; removed: FloorplanElement[] } => {
    const direct = new Set(ids);
    const doomed = new Set(ids);
    for (const element of elements) {
        if (element.kind === `wall` && direct.has(element.id)) {
            for (const opening of openingsOfWall(elements, element.id)) doomed.add(opening.id);
        }
    }
    const removed = elements.filter((e) => doomed.has(e.id));
    return { elements: elements.filter((e) => !doomed.has(e.id)), removed };
};

/**
 * Deep-clone elements with FRESH ids (the DB primary key is global, so ids
 * must never repeat across levels or paste operations). Opening anchors that
 * point at a wall inside the cloned set are remapped to the clone's id;
 * anchors pointing outside stay (paste-on-same-level keeps the host wall).
 */
export const cloneElements = (elements: readonly FloorplanElement[]): FloorplanElement[] => {
    const idMap = new Map(elements.map((e) => [e.id, newId()]));
    return elements.map((element) => {
        const clone = structuredClone(element) as FloorplanElement;
        clone.id = idMap.get(element.id) as string;
        if (isOpening(clone)) {
            const mapped = idMap.get(clone.wall.wallId);
            if (mapped) clone.wall = { ...clone.wall, wallId: mapped };
        }
        return clone;
    });
};

export const cloneLevel = (level: FloorplanLevel): FloorplanLevel => {
    return {
        ...level,
        id: newId(),
        background: level.background ? { ...level.background } : level.background,
        elements: cloneElements(level.elements)
    };
};

export const levelById = (
    document: FloorplanDocument,
    levelId: string
): FloorplanLevel | undefined => document.levels.find((l) => l.id === levelId);

export const elementById = (level: FloorplanLevel, id: string): FloorplanElement | undefined =>
    level.elements.find((e) => e.id === id);
