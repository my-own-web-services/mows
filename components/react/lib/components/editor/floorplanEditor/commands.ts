/** The editor's undo unit: small, JSON-serializable commands (the mows
 *  ActionManager persists undo payloads to sessionStorage under a byte
 *  budget, so whole-document snapshots are off the table). `applyCommand` is
 *  pure with structural sharing; `invertCommand` is total — every command
 *  knows its exact inverse, including cascades.
 *
 *  Design note: commands store RESULT values, not recipes. A vertex drag that
 *  re-clamps openings records those anchor patches explicitly (`openings`),
 *  so apply/invert never re-derive geometry and round-trip bit-exactly. */

import type {
    BackgroundImage,
    FloorplanDocument,
    FloorplanElement,
    FloorplanLevel,
    Vec2,
    WallAnchor
} from "./types";
import { deleteElements, isOpening } from "./document";

export interface OpeningAnchorPatch {
    id: string;
    before: WallAnchor;
    after: WallAnchor;
}

export type FloorplanCommand =
    /** `indices` (parallel to `elements`) restores original array positions on
     *  undo of a removal — list order is the zOrder tie-break, so it matters.
     *  Omitted for fresh creations (append). */
    | {
          type: `add-elements`;
          levelId: string;
          elements: FloorplanElement[];
          indices?: number[];
      }
    /** Snapshots include cascaded openings — one undo restores wall + openings. */
    | {
          type: `remove-elements`;
          levelId: string;
          elements: FloorplanElement[];
          indices?: number[];
      }
    | { type: `move-elements`; levelId: string; ids: string[]; delta: Vec2 }
    | {
          type: `move-vertex`;
          levelId: string;
          id: string;
          vertexIndex: number;
          before: Vec2;
          after: Vec2;
          /** Anchor re-clamps caused by this vertex move (recorded at commit). */
          openings: OpeningAnchorPatch[];
      }
    | {
          type: `move-opening`;
          levelId: string;
          id: string;
          before: WallAnchor;
          after: WallAnchor;
      }
    /** Shallow property patches; bags hold ONLY the touched keys. */
    | {
          type: `update-properties`;
          levelId: string;
          id: string;
          before: Record<string, unknown>;
          after: Record<string, unknown>;
      }
    | { type: `add-level`; level: FloorplanLevel; index: number }
    | { type: `remove-level`; level: FloorplanLevel; index: number }
    /** Background set/remove/calibrate/opacity — `null` means "no background". */
    | {
          type: `set-background`;
          levelId: string;
          before: BackgroundImage | null;
          after: BackgroundImage | null;
      };

class CommandError extends Error {
    constructor(message: string) {
        super(`FloorplanEditor command: ${message}`);
        this.name = `FloorplanCommandError`;
    }
}

const requireLevel = (document: FloorplanDocument, levelId: string): FloorplanLevel => {
    const level = document.levels.find((l) => l.id === levelId);
    if (!level) throw new CommandError(`level ${levelId} not found`);
    return level;
};

const mapLevel = (
    document: FloorplanDocument,
    levelId: string,
    fn: (level: FloorplanLevel) => FloorplanLevel
): FloorplanDocument => ({
    ...document,
    levels: document.levels.map((l) => (l.id === levelId ? fn(l) : l))
});

const requireElement = (level: FloorplanLevel, id: string): FloorplanElement => {
    const element = level.elements.find((e) => e.id === id);
    if (!element) throw new CommandError(`element ${id} not found on level ${level.id}`);
    return element;
};

const translated = (element: FloorplanElement, delta: Vec2): FloorplanElement => {
    switch (element.kind) {
        case `wall`:
        case `zone`:
        case `stairs`:
            return {
                ...element,
                points: element.points.map(([x, y]) => [x + delta[0], y + delta[1]] as Vec2)
            };
        case `fixture`:
        case `custom`:
            return {
                ...element,
                position: [element.position[0] + delta[0], element.position[1] + delta[1]]
            };
        // Openings are parameterised by their wall and move with it.
        case `door`:
        case `window`:
            return element;
    }
};

/** Apply `command` to `document`; throws when a referenced id is missing (the
 *  undo bridge surfaces that as "document changed, entry dropped"). */
export const applyCommand = (
    document: FloorplanDocument,
    command: FloorplanCommand
): FloorplanDocument => {
    switch (command.type) {
        case `add-elements`: {
            const level = requireLevel(document, command.levelId);
            const existing = new Set(level.elements.map((e) => e.id));
            for (const element of command.elements) {
                if (existing.has(element.id))
                    throw new CommandError(`element ${element.id} already exists`);
            }
            return mapLevel(document, command.levelId, (l) => {
                if (!command.indices)
                    return { ...l, elements: [...l.elements, ...command.elements] };
                // Re-insert ascending so recorded original positions line up.
                const elements = [...l.elements];
                command.elements
                    .map((element, i) => ({
                        element,
                        index: command.indices?.[i] ?? elements.length
                    }))
                    .sort((a, b) => a.index - b.index)
                    .forEach(({ element, index }) => {
                        elements.splice(Math.min(Math.max(index, 0), elements.length), 0, element);
                    });
                return { ...l, elements };
            });
        }
        case `remove-elements`: {
            const level = requireLevel(document, command.levelId);
            for (const element of command.elements) requireElement(level, element.id);
            const doomed = new Set(command.elements.map((e) => e.id));
            return mapLevel(document, command.levelId, (l) => ({
                ...l,
                elements: l.elements.filter((e) => !doomed.has(e.id))
            }));
        }
        case `move-elements`: {
            const level = requireLevel(document, command.levelId);
            for (const id of command.ids) requireElement(level, id);
            const moving = new Set(command.ids);
            return mapLevel(document, command.levelId, (l) => ({
                ...l,
                elements: l.elements.map((e) =>
                    moving.has(e.id) ? translated(e, command.delta) : e
                )
            }));
        }
        case `move-vertex`: {
            const level = requireLevel(document, command.levelId);
            const element = requireElement(level, command.id);
            if (!(`points` in element) || command.vertexIndex >= element.points.length) {
                throw new CommandError(
                    `element ${command.id} has no vertex ${command.vertexIndex}`
                );
            }
            const anchorById = new Map(command.openings.map((p) => [p.id, p.after]));
            for (const patch of command.openings) requireElement(level, patch.id);
            return mapLevel(document, command.levelId, (l) => ({
                ...l,
                elements: l.elements.map((e) => {
                    if (e.id === command.id && `points` in e) {
                        const points = e.points.map((p, i) =>
                            i === command.vertexIndex ? command.after : p
                        );
                        return { ...e, points };
                    }
                    const anchor = anchorById.get(e.id);
                    if (anchor && isOpening(e)) return { ...e, wall: anchor };
                    return e;
                })
            }));
        }
        case `move-opening`: {
            const level = requireLevel(document, command.levelId);
            const element = requireElement(level, command.id);
            if (!isOpening(element))
                throw new CommandError(`element ${command.id} is not an opening`);
            return mapLevel(document, command.levelId, (l) => ({
                ...l,
                elements: l.elements.map((e) =>
                    e.id === command.id ? { ...e, wall: command.after } : e
                )
            }));
        }
        case `update-properties`: {
            const level = requireLevel(document, command.levelId);
            requireElement(level, command.id);
            return mapLevel(document, command.levelId, (l) => ({
                ...l,
                elements: l.elements.map((e) =>
                    e.id === command.id ? ({ ...e, ...command.after } as FloorplanElement) : e
                )
            }));
        }
        case `add-level`: {
            if (document.levels.some((l) => l.id === command.level.id)) {
                throw new CommandError(`level ${command.level.id} already exists`);
            }
            const levels = [...document.levels];
            levels.splice(Math.min(Math.max(command.index, 0), levels.length), 0, command.level);
            return { ...document, levels };
        }
        case `remove-level`: {
            requireLevel(document, command.level.id);
            return {
                ...document,
                levels: document.levels.filter((l) => l.id !== command.level.id)
            };
        }
        case `set-background`: {
            requireLevel(document, command.levelId);
            return mapLevel(document, command.levelId, (l) => ({
                ...l,
                background: command.after
            }));
        }
    }
};

/** The exact inverse — `applyCommand(applyCommand(doc, c), invertCommand(c))`
 *  deep-equals `doc` for every command. */
export const invertCommand = (command: FloorplanCommand): FloorplanCommand => {
    switch (command.type) {
        case `add-elements`:
            return { ...command, type: `remove-elements` };
        case `remove-elements`:
            return { ...command, type: `add-elements` };
        case `move-elements`:
            return { ...command, delta: [-command.delta[0], -command.delta[1]] };
        case `move-vertex`:
            return {
                ...command,
                before: command.after,
                after: command.before,
                openings: command.openings.map((p) => ({
                    id: p.id,
                    before: p.after,
                    after: p.before
                }))
            };
        case `move-opening`:
            return { ...command, before: command.after, after: command.before };
        case `update-properties`:
            return { ...command, before: command.after, after: command.before };
        case `add-level`:
            return { ...command, type: `remove-level` };
        case `remove-level`:
            return { ...command, type: `add-level` };
        case `set-background`:
            return { ...command, before: command.after, after: command.before };
    }
};

/**
 * Build the removal command for `ids` on `level`: cascades wall openings and
 * records snapshots + original positions so one undo restores everything
 * exactly where it was. Returns `null` when nothing would be removed.
 */
export const buildRemoveElements = (
    level: FloorplanLevel,
    ids: readonly string[]
): FloorplanCommand | null => {
    const { removed } = deleteElements(level.elements, ids);
    if (removed.length === 0) return null;
    const indexById = new Map(level.elements.map((e, i) => [e.id, i]));
    return {
        type: `remove-elements`,
        levelId: level.id,
        elements: removed,
        indices: removed.map((e) => indexById.get(e.id) as number)
    };
};

/** History-panel label: a `t.actions` key plus interpolation params. */
export const describeCommand = (
    command: FloorplanCommand
): {
    labelKey: string;
    count: number;
} => {
    switch (command.type) {
        case `add-elements`:
            return {
                labelKey: `floorplanEditor.cmd.addElements`,
                count: command.elements.length
            };
        case `remove-elements`:
            return {
                labelKey: `floorplanEditor.cmd.removeElements`,
                count: command.elements.length
            };
        case `move-elements`:
            return {
                labelKey: `floorplanEditor.cmd.moveElements`,
                count: command.ids.length
            };
        case `move-vertex`:
            return { labelKey: `floorplanEditor.cmd.moveVertex`, count: 1 };
        case `move-opening`:
            return { labelKey: `floorplanEditor.cmd.moveOpening`, count: 1 };
        case `update-properties`:
            return { labelKey: `floorplanEditor.cmd.updateProperties`, count: 1 };
        case `add-level`:
            return { labelKey: `floorplanEditor.cmd.addLevel`, count: 1 };
        case `remove-level`:
            return { labelKey: `floorplanEditor.cmd.removeLevel`, count: 1 };
        case `set-background`:
            return { labelKey: `floorplanEditor.cmd.setBackground`, count: 1 };
    }
};
