import { Button, type ButtonProps } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import baseEnglishTranslation from "@/lib/languages/en-US/default";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import * as React from "react";
import { PureComponent, type CSSProperties, type ReactNode } from "react";

export interface OptionItem {
    readonly id: string;
    readonly label: string;
    readonly enabled: boolean;
}

interface OptionPickerProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly options: readonly OptionItem[];
    readonly onOptionChange: (id: string, enabled: boolean) => void;
    readonly triggerComponent?: ReactNode;
    readonly disabled?: boolean;
    readonly showCount?: boolean;
    readonly header?: ReactNode;
    readonly triggerVariant?: ButtonProps[`variant`];
    readonly triggerSize?: ButtonProps[`size`];
    /** Overrides the translated "No options available" row shown when
     * `options` is empty. */
    readonly emptyLabel?: ReactNode;
}

interface OptionPickerState {
    readonly open: boolean;
}

export default class OptionPicker extends PureComponent<OptionPickerProps, OptionPickerState> {
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;

    constructor(props: OptionPickerProps) {
        super(props);
        this.state = {
            open: false
        };
    }

    componentDidMount = async () => {};

    handleOpenChange = (open: boolean) => {
        this.setState({ open });
    };

    handleOptionToggle = (id: string, enabled: boolean) => {
        this.props.onOptionChange(id, enabled);
    };

    render = () => {
        const {
            options,
            triggerComponent,
            disabled = false,
            showCount = true,
            header,
            triggerVariant = `iconStandalone`,
            triggerSize = `sm`,
            emptyLabel
        } = this.props;
        const t = this.context?.t.optionPicker ?? baseEnglishTranslation.optionPicker;
        // Default the trigger label via the Translation system rather than a
        // baked-in English literal.
        const trigger = triggerComponent ?? t.trigger;
        const enabledCount = options.filter((option) => option.enabled).length;
        const totalCount = options.length;

        return (
            <DropdownMenu open={this.state.open} onOpenChange={this.handleOpenChange}>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant={triggerVariant}
                        size={triggerSize}
                        disabled={disabled}
                        style={{ ...this.props.style }}
                        className={cn(
                            `OptionPicker inline-flex cursor-pointer items-center`,
                            this.props.className
                        )}
                    >
                        <span className={`inline-flex items-center gap-2`}>
                            {trigger}
                            {showCount && (
                                <span className={`text-muted-foreground`}>
                                    ({enabledCount}/{totalCount})
                                </span>
                            )}
                        </span>
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align={`start`}>
                    {header && (
                        <>
                            <DropdownMenuLabel>{header}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                        </>
                    )}
                    {options.length === 0 ? (
                        <div
                            className={`px-2 py-1.5 text-sm text-muted-foreground`}
                            role={`note`}
                        >
                            {emptyLabel ?? t.empty}
                        </div>
                    ) : (
                        options.map((option) => (
                            <DropdownMenuCheckboxItem
                                key={option.id}
                                className={`cursor-pointer`}
                                checked={option.enabled}
                                onCheckedChange={(checked) =>
                                    this.handleOptionToggle(option.id, checked || false)
                                }
                                onSelect={(event) => {
                                    event.preventDefault();
                                }}
                            >
                                {option.label}
                            </DropdownMenuCheckboxItem>
                        ))
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
        );
    };
}
