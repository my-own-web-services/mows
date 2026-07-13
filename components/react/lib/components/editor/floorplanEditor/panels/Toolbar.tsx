/** Vertical icon toolbar (Photoshop-style tool rail). Tooltips carry the
 *  localized name plus the single-letter hotkey; the active tool is marked
 *  with `aria-pressed` and the primary variant. */

import type { LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import type { ToolId } from "../editorTypes";

export interface ToolbarTool {
    id: ToolId;
    label: string;
    icon: LucideIcon;
    /** Displayed in the tooltip and set as `aria-keyshortcuts`. */
    hotkey?: string;
    disabled?: boolean;
}

export const Toolbar = ({
    tools,
    activeTool,
    onSelect,
    ariaLabel
}: {
    tools: ToolbarTool[];
    activeTool: ToolId;
    onSelect(tool: ToolId): void;
    ariaLabel: string;
}) => {
    return (
        <TooltipProvider delayDuration={300}>
            <div
                role={`toolbar`}
                aria-orientation={`vertical`}
                aria-label={ariaLabel}
                className={`border-border bg-card flex w-12 flex-col items-center gap-1 border-r p-1.5`}
            >
                {tools.map(({ id, label, icon: Icon, hotkey, disabled }) => (
                    <Tooltip key={id}>
                        <TooltipTrigger asChild>
                            <Button
                                type={`button`}
                                size={`icon`}
                                variant={activeTool === id ? `default` : `ghost`}
                                aria-pressed={activeTool === id}
                                aria-label={label}
                                aria-keyshortcuts={hotkey}
                                data-testid={`fp-tool-${id}`}
                                disabled={disabled}
                                onClick={() => onSelect(id)}
                            >
                                <Icon className={`size-4`} aria-hidden={`true`} />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent side={`right`}>
                            {label}
                            {hotkey ? ` (${hotkey.toUpperCase()})` : ``}
                        </TooltipContent>
                    </Tooltip>
                ))}
            </div>
        </TooltipProvider>
    );
};
