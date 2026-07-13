import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PureComponent, type ContextType, type CSSProperties, type ReactNode } from "react";
import baseEnglishTranslation from "@/lib/languages/en-US/default";
import { MowsContext } from "@/lib/mowsContext/MowsContext";

export interface ButtonSelectOption {
    readonly id: string;
    readonly icon: ReactNode;
    /**
     * Human-readable name for this option. Required: it is the icon-only
     * button's accessible name (`aria-label`) and its native tooltip
     * (`title`), so an icon-only control is never left without a name.
     */
    readonly label: string;
    readonly disabled?: boolean;
}

interface ButtonSelectProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly options: readonly ButtonSelectOption[];
    readonly selectedId?: string;
    readonly onSelectionChange: (id: string) => void;
    readonly disabled?: boolean;
    readonly size?: `sm` | `lg` | `icon-sm` | `icon` | `icon-lg` | `default`;
    /**
     * Accessible name for the whole group (`aria-label` on the
     * `role="group"` wrapper). Falls back to the translated default
     * (`t.buttonSelect.groupLabel`) when omitted.
     */
    readonly ariaLabel?: string;
    /** Forwarded to the outer group wrapper as `data-testid`. */
    // eslint-disable-next-line quotes
    readonly "data-testid"?: string;
    /** Forwarded to the outer group wrapper as its DOM `id`. */
    readonly id?: string;
}

type ButtonSelectState = Record<string, never>;

export default class ButtonSelect extends PureComponent<ButtonSelectProps, ButtonSelectState> {
    static contextType = MowsContext;
    declare context: ContextType<typeof MowsContext>;

    constructor(props: ButtonSelectProps) {
        super(props);
        this.state = {};
    }

    componentDidMount = async () => {};

    handleOptionClick = (id: string) => {
        if (this.props.disabled) return;

        this.props.onSelectionChange(id);
    };

    render = () => {
        const { options, selectedId, disabled = false, size = `sm` } = this.props;
        const groupLabel =
            this.props.ariaLabel ??
            this.context?.t.buttonSelect.groupLabel ??
            baseEnglishTranslation.buttonSelect.groupLabel;

        return (
            <div
                style={{ ...this.props.style }}
                className={cn(`ButtonSelect inline-flex rounded-md`, this.props.className)}
                role={`group`}
                aria-label={groupLabel}
                id={this.props.id}
                data-testid={this.props[`data-testid`]}
            >
                {options.map((option, index) => {
                    const isSelected = selectedId === option.id;
                    return (
                        <Button
                            key={option.id}
                            variant={`outline`}
                            size={size}
                            disabled={disabled || option.disabled}
                            onClick={() => this.handleOptionClick(option.id)}
                            className={cn(
                                `rounded-none border-r-0 transition-all duration-200 focus:z-10`,
                                index === 0 && `rounded-l-md`,
                                index === options.length - 1 && `rounded-r-md border-r`,
                                // Selected uses the primary token so it never
                                // collapses into the accent-coloured hover state
                                // of a merely hovered, unselected option. Colour
                                // only — no size/weight change, so no layout
                                // shift between states.
                                isSelected &&
                                    `bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground`
                            )}
                            title={option.label}
                            aria-label={option.label}
                            aria-pressed={isSelected}
                        >
                            {option.icon}
                        </Button>
                    );
                })}
            </div>
        );
    };
}
