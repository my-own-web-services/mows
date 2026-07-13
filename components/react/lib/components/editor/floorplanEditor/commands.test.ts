import { describe, expect, it } from "vitest";

import type {
    DoorElement,
    FixtureElement,
    FloorplanDocument,
    FloorplanLevel,
    Vec2,
    WallElement,
    ZoneElement
} from "./types";
import {
    applyCommand,
    buildRemoveElements,
    describeCommand,
    invertCommand,
    type FloorplanCommand
} from "./commands";

const wall: WallElement = {
    id: `wall-1`,
    kind: `wall`,
    points: [
        [0, 0],
        [10, 0]
    ],
    closed: false,
    thickness: 0.2,
    height: 2.7,
    baseHeight: 0,
    zOrder: 0
};

const doorOnWall: DoorElement = {
    id: `door-1`,
    kind: `door`,
    wall: { wallId: `wall-1`, segment: 0, offset: 3 },
    width: 1,
    height: 2.1,
    hinge: `start`,
    swingSide: `left`,
    zOrder: 0
};

const zone: ZoneElement = {
    id: `zone-1`,
    kind: `zone`,
    points: [
        [0, 0],
        [4, 0],
        [4, 4]
    ],
    zOrder: 0
};

const fixture: FixtureElement = {
    id: `fixture-1`,
    kind: `fixture`,
    position: [2, 2],
    rotationDeg: 0,
    size: [1, 0.6],
    height: 1,
    baseHeight: 0,
    zOrder: 0
};

const level: FloorplanLevel = {
    id: `level-1`,
    name: `EG`,
    ordinal: 0,
    elevation: 0,
    background: null,
    elements: [wall, doorOnWall, zone, fixture]
};

const doc: FloorplanDocument = { schemaVersion: 1, levels: [level] };

/** apply ∘ invert ∘ apply must reproduce the input document exactly. */
const expectRoundTrip = (command: FloorplanCommand, input: FloorplanDocument = doc) => {
    const forward = applyCommand(input, command);
    const back = applyCommand(forward, invertCommand(command));
    expect(back).toEqual(input);
    return forward;
};

describe(`applyCommand / invertCommand round-trips`, () => {
    it(`add-elements appends and inverts to a removal`, () => {
        const extra: ZoneElement = { ...zone, id: `zone-2` };
        const forward = expectRoundTrip({
            type: `add-elements`,
            levelId: `level-1`,
            elements: [extra]
        });
        expect(forward.levels[0].elements.map((e) => e.id)).toContain(`zone-2`);
    });

    it(`remove-elements restores ORIGINAL array positions on undo`, () => {
        const command = buildRemoveElements(level, [`wall-1`]);
        expect(command).not.toBeNull();
        const forward = expectRoundTrip(command as FloorplanCommand);
        // Cascade: the door anchored to the wall went with it.
        expect(forward.levels[0].elements.map((e) => e.id)).toEqual([`zone-1`, `fixture-1`]);
    });

    it(`move-elements translates vertices and positions, skipping openings`, () => {
        const command: FloorplanCommand = {
            type: `move-elements`,
            levelId: `level-1`,
            ids: [`wall-1`, `zone-1`, `fixture-1`, `door-1`],
            delta: [2, -1]
        };
        const forward = expectRoundTrip(command);
        const [movedWall, movedDoor, movedZone, movedFixture] = forward.levels[0].elements as [
            WallElement,
            DoorElement,
            ZoneElement,
            FixtureElement
        ];
        expect(movedWall.points[0]).toEqual([2, -1]);
        expect(movedZone.points[2]).toEqual([6, 3]);
        expect(movedFixture.position).toEqual([4, 1]);
        // The opening is parameterised by its wall and carries no coordinates.
        expect(movedDoor.wall).toEqual(doorOnWall.wall);
    });

    it(`move-vertex applies the vertex AND its recorded opening patches`, () => {
        const command: FloorplanCommand = {
            type: `move-vertex`,
            levelId: `level-1`,
            id: `wall-1`,
            vertexIndex: 1,
            before: [10, 0],
            after: [4, 0],
            openings: [
                {
                    id: `door-1`,
                    before: { wallId: `wall-1`, segment: 0, offset: 3 },
                    after: { wallId: `wall-1`, segment: 0, offset: 3.5 }
                }
            ]
        };
        const forward = expectRoundTrip(command);
        const [w, d] = forward.levels[0].elements as [WallElement, DoorElement];
        expect(w.points[1]).toEqual([4, 0]);
        expect(d.wall.offset).toBe(3.5);
    });

    it(`move-opening swaps anchors`, () => {
        const forward = expectRoundTrip({
            type: `move-opening`,
            levelId: `level-1`,
            id: `door-1`,
            before: doorOnWall.wall,
            after: { wallId: `wall-1`, segment: 0, offset: 7 }
        });
        expect((forward.levels[0].elements[1] as DoorElement).wall.offset).toBe(7);
    });

    it(`update-properties patches only the touched keys`, () => {
        const forward = expectRoundTrip({
            type: `update-properties`,
            levelId: `level-1`,
            id: `wall-1`,
            before: { thickness: 0.2, label: undefined },
            after: { thickness: 0.36, label: `Außenwand` }
        });
        const patched = forward.levels[0].elements[0] as WallElement;
        expect(patched.thickness).toBe(0.36);
        expect(patched.label).toBe(`Außenwand`);
        expect(patched.height).toBe(2.7);
    });

    it(`add-level / remove-level restore the level position`, () => {
        const upper: FloorplanLevel = {
            id: `level-2`,
            name: `OG`,
            ordinal: 1,
            elevation: 3,
            background: null,
            elements: []
        };
        const two = applyCommand(doc, {
            type: `add-level`,
            level: upper,
            index: 1
        });
        expect(two.levels.map((l) => l.id)).toEqual([`level-1`, `level-2`]);
        // Removing the FIRST level and undoing must put it back at index 0.
        const forward = expectRoundTrip(
            { type: `remove-level`, level: two.levels[0], index: 0 },
            two
        );
        expect(forward.levels.map((l) => l.id)).toEqual([`level-2`]);
    });

    it(`set-background covers set, calibrate and clear`, () => {
        const background = {
            src: `blob:x`,
            metresPerPixel: 0.02,
            origin: [0, 0] as Vec2,
            rotationDeg: 0,
            opacity: 0.35
        };
        const withBg = expectRoundTrip({
            type: `set-background`,
            levelId: `level-1`,
            before: null,
            after: background
        });
        expect(withBg.levels[0].background).toEqual(background);
        expectRoundTrip(
            {
                type: `set-background`,
                levelId: `level-1`,
                before: background,
                after: null
            },
            withBg
        );
    });
});

describe(`failure modes`, () => {
    it(`throws on unknown level, unknown element and duplicate add`, () => {
        expect(() =>
            applyCommand(doc, {
                type: `set-background`,
                levelId: `nope`,
                before: null,
                after: null
            })
        ).toThrow();
        expect(() =>
            applyCommand(doc, {
                type: `move-elements`,
                levelId: `level-1`,
                ids: [`ghost`],
                delta: [1, 1]
            })
        ).toThrow();
        expect(() =>
            applyCommand(doc, {
                type: `add-elements`,
                levelId: `level-1`,
                elements: [wall]
            })
        ).toThrow();
        expect(() =>
            applyCommand(doc, {
                type: `move-opening`,
                levelId: `level-1`,
                id: `zone-1`,
                before: doorOnWall.wall,
                after: doorOnWall.wall
            })
        ).toThrow();
    });

    it(`buildRemoveElements returns null when nothing matches`, () => {
        expect(buildRemoveElements(level, [`ghost`])).toBeNull();
    });
});

describe(`describeCommand`, () => {
    it(`produces a label key and count per command`, () => {
        expect(
            describeCommand({
                type: `move-elements`,
                levelId: `l`,
                ids: [`a`, `b`],
                delta: [0, 0]
            })
        ).toEqual({
            labelKey: `floorplanEditor.cmd.moveElements`,
            count: 2
        });
        expect(describeCommand({ type: `add-level`, level, index: 0 }).labelKey).toBe(
            `floorplanEditor.cmd.addLevel`
        );
    });
});
