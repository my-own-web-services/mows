import { describe, expect, it } from "vitest";

import type {
    CustomElement,
    CustomElementDefinition,
    DoorElement,
    FloorplanDocument,
    StairsElement,
    Vec2,
    WallElement,
    ZoneElement
} from "./types";
import {
    cloneElements,
    cloneLevel,
    deleteElements,
    newId,
    normalizeDocument,
    roundM
} from "./document";

const wall = (id: string, points: Vec2[]): WallElement => ({
    id,
    kind: `wall`,
    points,
    closed: false,
    thickness: 0.2,
    height: 2.7,
    baseHeight: 0,
    zOrder: 0
});

const door = (id: string, wallId: string, offset = 3): DoorElement => ({
    id,
    kind: `door`,
    wall: { wallId, segment: 0, offset },
    width: 1,
    height: 2.1,
    hinge: `start`,
    swingSide: `left`,
    zOrder: 0
});

describe(`newId / roundM`, () => {
    it(`generates unique ids and rounds to 0.1 mm`, () => {
        expect(newId()).not.toBe(newId());
        expect(roundM(1.00004)).toBe(1);
        expect(roundM(1.00005)).toBe(1.0001);
        expect(roundM(-2.33333)).toBe(-2.3333);
    });
});

describe(`normalizeDocument`, () => {
    const withElements = (
        elements: FloorplanDocument[`levels`][0][`elements`]
    ): FloorplanDocument => ({
        schemaVersion: 1,
        levels: [
            {
                id: `l1`,
                name: `EG`,
                ordinal: 0,
                elevation: 0,
                background: null,
                elements
            }
        ]
    });

    it(`drops openings whose wall is missing`, () => {
        const doc = normalizeDocument(withElements([door(`d1`, `ghost`)]));
        expect(doc.levels[0].elements).toHaveLength(0);
    });

    it(`collapses duplicate vertices and drops degenerate walls/zones`, () => {
        const doc = normalizeDocument(
            withElements([
                wall(`w1`, [
                    [0, 0],
                    [0, 0],
                    [5, 0]
                ]),
                wall(`w2`, [
                    [1, 1],
                    [1, 1]
                ]),
                {
                    id: `z1`,
                    kind: `zone`,
                    points: [
                        [0, 0],
                        [1, 0]
                    ],
                    zOrder: 0
                } as ZoneElement
            ])
        );
        expect(doc.levels[0].elements.map((e) => e.id)).toEqual([`w1`]);
        expect((doc.levels[0].elements[0] as WallElement).points).toEqual([
            [0, 0],
            [5, 0]
        ]);
    });

    it(`re-clamps opening anchors after vertex dedupe`, () => {
        const doc = normalizeDocument(
            withElements([
                wall(`w1`, [
                    [0, 0],
                    [5, 0]
                ]),
                door(`d1`, `w1`, 99)
            ])
        );
        const d = doc.levels[0].elements[1] as DoorElement;
        expect(d.wall.offset).toBeCloseTo(4.5, 9);
    });

    it(`nulls dangling stairs targets and keeps valid ones`, () => {
        const stairs: StairsElement = {
            id: `s1`,
            kind: `stairs`,
            points: [
                [0, 0],
                [2, 0],
                [2, 3]
            ],
            directionDeg: 0,
            steps: 12,
            targetLevelId: `ghost`,
            zOrder: 0
        };
        const doc = normalizeDocument(withElements([stairs]));
        expect((doc.levels[0].elements[0] as StairsElement).targetLevelId).toBeNull();
    });

    it(`clamps background opacity and rejects a non-positive scale`, () => {
        const doc = normalizeDocument({
            schemaVersion: 1,
            levels: [
                {
                    id: `l1`,
                    name: `EG`,
                    ordinal: 0,
                    elevation: 0,
                    background: {
                        src: `x`,
                        metresPerPixel: -1,
                        origin: [0, 0],
                        rotationDeg: 0,
                        opacity: 7
                    },
                    elements: []
                }
            ]
        });
        expect(doc.levels[0].background?.metresPerPixel).toBeNull();
        expect(doc.levels[0].background?.opacity).toBe(1);
    });

    it(`runs migrateProps for registered custom kinds and passes unknown ones through untouched`, () => {
        const known: CustomElement = {
            id: `c1`,
            kind: `custom`,
            customKind: `table`,
            position: [1, 1],
            rotationDeg: 0,
            props: { seats: `4` },
            zOrder: 0
        };
        const unknown: CustomElement = { ...known, id: `c2`, customKind: `alien` };
        const definition: CustomElementDefinition = {
            id: `table`,
            label: `Table`,
            icon: null,
            defaultProps: { seats: 2 },
            render: () => null,
            migrateProps: (raw) => ({
                seats: Number((raw as { seats?: unknown })?.seats ?? 2)
            })
        };
        const doc = normalizeDocument(
            {
                schemaVersion: 1,
                levels: [
                    {
                        id: `l1`,
                        name: `EG`,
                        ordinal: 0,
                        elevation: 0,
                        background: null,
                        elements: [known, unknown]
                    }
                ]
            },
            [definition]
        );
        expect((doc.levels[0].elements[0] as CustomElement).props).toEqual({
            seats: 4
        });
        // Round-trip safety: unregistered kinds keep their exact object.
        expect(doc.levels[0].elements[1]).toBe(unknown);
    });
});

describe(`deleteElements`, () => {
    it(`cascades wall openings and reports removals in original order`, () => {
        const w = wall(`w1`, [
            [0, 0],
            [10, 0]
        ]);
        const d = door(`d1`, `w1`);
        const z: ZoneElement = {
            id: `z1`,
            kind: `zone`,
            points: [
                [0, 0],
                [1, 0],
                [1, 1]
            ],
            zOrder: 0
        };
        const result = deleteElements([w, d, z], [`w1`]);
        expect(result.elements.map((e) => e.id)).toEqual([`z1`]);
        expect(result.removed.map((e) => e.id)).toEqual([`w1`, `d1`]);
    });
});

describe(`cloneElements / cloneLevel`, () => {
    it(`re-ids clones and remaps opening anchors inside the cloned set`, () => {
        const w = wall(`w1`, [
            [0, 0],
            [10, 0]
        ]);
        const d = door(`d1`, `w1`);
        const [wClone, dClone] = cloneElements([w, d]) as [WallElement, DoorElement];
        expect(wClone.id).not.toBe(`w1`);
        expect(dClone.id).not.toBe(`d1`);
        expect(dClone.wall.wallId).toBe(wClone.id);
    });

    it(`keeps anchors pointing outside the cloned set`, () => {
        const d = door(`d1`, `w-external`);
        const [clone] = cloneElements([d]) as [DoorElement];
        expect(clone.wall.wallId).toBe(`w-external`);
    });

    it(`cloneLevel re-ids the level and its elements without touching the source`, () => {
        const source = {
            id: `l1`,
            name: `EG`,
            ordinal: 0,
            elevation: 0,
            background: null,
            elements: [
                wall(`w1`, [
                    [0, 0],
                    [10, 0]
                ])
            ]
        };
        const clone = cloneLevel(source);
        expect(clone.id).not.toBe(`l1`);
        expect(clone.elements[0].id).not.toBe(`w1`);
        expect(source.elements[0].id).toBe(`w1`);
    });
});
