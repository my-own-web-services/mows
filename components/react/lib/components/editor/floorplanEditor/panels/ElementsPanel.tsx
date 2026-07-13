/** The elements list ("layers panel"): one row per element on the active
 *  level with a permanent delete button (visible always — touch and a11y,
 *  not hover-revealed). Rows and canvas shapes hover-sync both ways. */

import {
    Armchair,
    Blinds,
    Box,
    BrickWall,
    DoorOpen,
    Footprints,
    SquareDashed,
    Trash2
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { isValidElement, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

import type { CustomElementDefinition, FloorplanElement } from "../types";
import type { FloorplanEditorStrings } from "../strings";

const KIND_ICONS: Record<string, LucideIcon> = {
    wall: BrickWall,
    door: DoorOpen,
    window: Blinds,
    zone: SquareDashed,
    stairs: Footprints,
    fixture: Armchair,
    custom: Box
};

export interface ElementRow {
    id: string;
    name: string;
    icon: ReactNode;
}

/** Display rows with per-kind numbering for unlabeled elements ("Wall 3"). */
export const buildElementRows = (
    elements: readonly FloorplanElement[],
    kinds: FloorplanEditorStrings[`kinds`],
    customDefinitions: readonly CustomElementDefinition[]
): ElementRow[] => {
    const counts: Record<string, number> = {};
    const customById = new Map(customDefinitions.map((d) => [d.id, d]));
    return elements.map((element) => {
        const kindKey = element.kind === `custom` ? element.customKind : element.kind;
        counts[kindKey] = (counts[kindKey] ?? 0) + 1;
        const definition =
            element.kind === `custom` ? customById.get(element.customKind) : undefined;
        const fallbackName =
            element.kind === `custom`
                ? (definition?.label ?? kinds.custom)
                : kinds[element.kind as keyof typeof kinds];
        const Icon = KIND_ICONS[element.kind] ?? Box;
        const customIcon = definition?.icon;
        return {
            id: element.id,
            name: element.label || `${fallbackName} ${counts[kindKey]}`,
            icon:
                customIcon && isValidElement(customIcon) ? (
                    customIcon
                ) : (
                    <Icon className={`size-4 shrink-0`} aria-hidden={`true`} />
                )
        };
    });
};

export const ElementsPanel = ({
    elements,
    selectedIds,
    hoveredId,
    strings,
    customDefinitions,
    onSelect,
    onHover,
    onDelete
}: {
    elements: readonly FloorplanElement[];
    selectedIds: ReadonlySet<string>;
    hoveredId: string | null;
    strings: FloorplanEditorStrings;
    customDefinitions: readonly CustomElementDefinition[];
    onSelect(id: string, additive: boolean): void;
    onHover(id: string | null): void;
    onDelete(id: string): void;
}) => {
    const rows = buildElementRows(elements, strings.kinds, customDefinitions);
    return (
        <section className={`flex min-h-0 flex-1 flex-col`} data-testid={`fp-elements-panel`}>
            <h3
                className={`text-muted-foreground border-border border-b px-3 py-2 text-xs font-medium tracking-wide uppercase`}
            >
                {strings.elementsPanel.heading}
            </h3>
            {rows.length === 0 ? (
                <p className={`text-muted-foreground px-3 py-3 text-sm`}>
                    {strings.elementsPanel.empty}
                </p>
            ) : (
                <ul
                    role={`listbox`}
                    aria-label={strings.elementsPanel.heading}
                    aria-multiselectable={`true`}
                    className={`min-h-0 flex-1 overflow-y-auto py-1`}
                >
                    {rows.map(({ id, name, icon }) => {
                        const selected = selectedIds.has(id);
                        return (
                            <li
                                key={id}
                                role={`option`}
                                aria-selected={selected}
                                data-testid={`fp-element-row`}
                                onPointerEnter={() => onHover(id)}
                                onPointerLeave={() => onHover(null)}
                                className={`group flex items-center gap-1 pr-1 ${
                                    selected
                                        ? `bg-secondary text-foreground`
                                        : hoveredId === id
                                          ? `bg-secondary/50 text-foreground`
                                          : `text-muted-foreground`
                                }`}
                            >
                                <button
                                    type={`button`}
                                    className={`flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-left text-sm`}
                                    onClick={(e) => onSelect(id, e.shiftKey)}
                                >
                                    {icon}
                                    <span className={`truncate`}>{name}</span>
                                </button>
                                <Button
                                    type={`button`}
                                    size={`icon`}
                                    variant={`ghost`}
                                    className={`size-7 shrink-0`}
                                    data-testid={`fp-element-delete`}
                                    aria-label={strings.elementsPanel.deleteElement.replace(
                                        `{label}`,
                                        name
                                    )}
                                    onClick={() => onDelete(id)}
                                >
                                    <Trash2 className={`size-3.5`} aria-hidden={`true`} />
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
};
