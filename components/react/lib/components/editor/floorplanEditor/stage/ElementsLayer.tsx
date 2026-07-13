/** Renders a level's elements in paint order (zOrder, then array index).
 *  Hidden elements are skipped entirely; locked ones render but the event
 *  router refuses to select them. */

import { useMemo } from "react";

import type {
    CustomElementDefinition,
    FloorplanElement,
    OpeningElement,
    WallElement
} from "../types";
import { isOpening } from "../document";
import {
    CustomShape,
    FixtureShape,
    OpeningShape,
    StairsShape,
    WallShape,
    ZoneShape
} from "./ElementShapes";

export const ElementsLayer = ({
    elements,
    selectedIds,
    hoveredId,
    pxPerMetre,
    customDefinitions,
    invalidOpeningTitle
}: {
    elements: readonly FloorplanElement[];
    selectedIds: ReadonlySet<string>;
    hoveredId: string | null;
    pxPerMetre: number;
    customDefinitions: readonly CustomElementDefinition[];
    invalidOpeningTitle: string;
}) => {
    const walls = useMemo(
        () =>
            new Map(
                elements.filter((e): e is WallElement => e.kind === `wall`).map((w) => [w.id, w])
            ),
        [elements]
    );
    const openings = useMemo(() => elements.filter(isOpening), [elements]);
    const customById = useMemo(
        () => new Map(customDefinitions.map((d) => [d.id, d])),
        [customDefinitions]
    );
    const ordered = useMemo(
        () =>
            elements
                .map((element, index) => ({ element, index }))
                .sort((a, b) => a.element.zOrder - b.element.zOrder || a.index - b.index)
                .map(({ element }) => element),
        [elements]
    );

    return (
        <g data-fp-layer={`elements`}>
            {ordered.map((element) => {
                if (element.hidden) return null;
                const selected = selectedIds.has(element.id);
                const hovered = hoveredId === element.id;
                switch (element.kind) {
                    case `wall`:
                        return (
                            <WallShape
                                key={element.id}
                                wall={element}
                                openings={openings}
                                selected={selected}
                                hovered={hovered}
                                pxPerMetre={pxPerMetre}
                            />
                        );
                    case `door`:
                    case `window`: {
                        const wall = walls.get((element as OpeningElement).wall.wallId);
                        if (!wall) return null;
                        return (
                            <OpeningShape
                                key={element.id}
                                opening={element as OpeningElement}
                                wall={wall}
                                selected={selected}
                                hovered={hovered}
                                pxPerMetre={pxPerMetre}
                                invalidTitle={invalidOpeningTitle}
                            />
                        );
                    }
                    case `zone`:
                        return (
                            <ZoneShape
                                key={element.id}
                                zone={element}
                                selected={selected}
                                hovered={hovered}
                                pxPerMetre={pxPerMetre}
                            />
                        );
                    case `stairs`:
                        return (
                            <StairsShape
                                key={element.id}
                                stairs={element}
                                selected={selected}
                                hovered={hovered}
                                pxPerMetre={pxPerMetre}
                            />
                        );
                    case `fixture`:
                        return (
                            <FixtureShape
                                key={element.id}
                                fixture={element}
                                selected={selected}
                                hovered={hovered}
                                pxPerMetre={pxPerMetre}
                            />
                        );
                    case `custom`:
                        return (
                            <CustomShape
                                key={element.id}
                                element={element}
                                definition={customById.get(element.customKind)}
                                selected={selected}
                                pxPerMetre={pxPerMetre}
                            />
                        );
                }
            })}
        </g>
    );
};
