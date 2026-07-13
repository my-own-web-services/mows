import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { cn } from "@/lib/utils";
import { Check, ChevronsUpDown } from "lucide-react";
import {
    forwardRef,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ForwardedRef,
    type HTMLAttributes,
    type KeyboardEvent,
    type ReactNode
} from "react";

// We accept arbitrary `<div>` props and forward them onto the popover
// trigger element. This is what lets a parent `<DropdownMenuItem asChild>`
// (or any Radix Slot) merge `role="menuitem"`, focus / keyboard handlers,
// `onSelect`, etc. through to the trigger — without this passthrough the
// merging stops at `<Popover>` (a context provider) and the trigger is
// invisible to assistive tech that scans for menu items.
export interface SearchSelectPickerProps<T>
    extends Omit<HTMLAttributes<HTMLDivElement>, `onSelect` | `children`> {
    readonly items: readonly T[];
    readonly selected?: T;
    readonly onSelect: (item: T) => void;
    readonly getId: (item: T) => string;
    readonly matchesSearch: (item: T, search: string) => boolean;
    readonly renderItemContent: (item: T) => ReactNode;
    /** Override what's shown in the popover trigger row. Defaults to renderItemContent. */
    readonly renderTriggerContent?: (item: T) => ReactNode;
    /** Search input placeholder. Defaults to `t.searchSelectPicker.placeholder`. */
    readonly placeholder?: string;
    /** Text shown when no items match the search. Defaults to `t.searchSelectPicker.emptyText`. */
    readonly emptyText?: string;
    /** Tooltip / accessible title of the popover trigger. Defaults to `t.searchSelectPicker.triggerTitle`. */
    readonly triggerTitle?: string;
    /** Shown in the trigger when nothing is selected (popover mode only). */
    readonly emptyTrigger?: ReactNode;
    readonly standalone?: boolean;
    /** Seed value for the internal open state (uncontrolled). */
    readonly defaultOpen?: boolean;
    /** Controlled open state. When provided the caller owns open/close and
     *  internal state is ignored. Combine with `onOpenChange` to track
     *  close gestures (Escape, outside click) so the controlled value stays
     *  in sync. */
    readonly open?: boolean;
    readonly autoFocus?: boolean;
    readonly onOpenChange?: (open: boolean) => void;
    readonly popoverContentClassName?: string;
}

// Sentinel passed as cmdk's `defaultValue` so it doesn't auto-select an
// item on mount — see comment at the `<Command>` usage below.
const CMDK_NO_INITIAL_SELECTION = `__cmdk-no-initial-selection__`;

// Hints that tell credential / autofill / TOTP detectors (KeePassXC, 1Password,
// LastPass, Bitwarden, browser autofill) that this search field is unrelated to
// any account input and should never be filled, saved, or treated as a TOTP.
//
// `type="search"` + a neutral name keeps KeePassXC's TOTP heuristic (which
// triggers on placeholder/label words like "code" — e.g. "Select code theme")
// from latching onto these inputs. The other data-* attributes opt out of the
// individual managers' autofill paths.
const ignoreCredentialManagersProps = {
    type: `search`,
    name: `mows-search`,
    autoComplete: `off`,
    autoCorrect: `off`,
    autoCapitalize: `off`,
    spellCheck: false,
    [`data-form-type`]: `other`,
    [`data-1p-ignore`]: ``,
    [`data-lpignore`]: `true`,
    [`data-bwignore`]: `true`,
    [`data-kpxc-skip`]: `true`
} as const;

const SearchSelectPickerInner = <T,>(
    {
        items,
        selected,
        onSelect,
        getId,
        matchesSearch,
        renderItemContent,
        renderTriggerContent,
        placeholder: placeholderProp,
        emptyText: emptyTextProp,
        triggerTitle: triggerTitleProp,
        emptyTrigger,
        standalone = false,
        defaultOpen = false,
        open: controlledOpen,
        autoFocus = false,
        onOpenChange,
        className,
        style,
        popoverContentClassName,
        ...triggerProps
    }: SearchSelectPickerProps<T>,
    ref: ForwardedRef<HTMLDivElement>
) => {
    // Pull default strings from context when the caller didn't supply them.
    // `useContext` returns undefined when rendered outside `<MowsProvider>`
    // (e.g. in tests) — the fallback literals keep the component self-contained.
    const ctx = useContext(MowsContext);
    const placeholder =
        placeholderProp ?? ctx?.t.searchSelectPicker.placeholder ?? `Search…`;
    const emptyText =
        emptyTextProp ?? ctx?.t.searchSelectPicker.emptyText ?? `No results found`;
    const triggerTitle =
        triggerTitleProp ?? ctx?.t.searchSelectPicker.triggerTitle ?? `Select`;

    // `defaultOpen` is a default initial value for the uncontrolled case.
    // When `open` is provided the caller owns the open state and internal
    // state is only used as a fallback so hooks are called unconditionally.
    const [internalOpen, setInternalOpen] = useState(defaultOpen);
    // Controlled mode: caller's `open` wins; uncontrolled: internal state.
    const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
    const inputRef = useRef<HTMLInputElement>(null);

    // We focus via ref + `preventScroll: true` instead of the HTML
    // `autoFocus` attribute, because the browser's default focus behaviour
    // scrolls the focused input into view — when the picker is rendered
    // mid-page (e.g. inside a doc-page example) that jumps the surrounding
    // scroll container away from the top.
    useEffect(() => {
        if (autoFocus) inputRef.current?.focus({ preventScroll: true });
        // Run once on mount only.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Build a stable id→item map so the cmdk filter function runs in O(1)
    // per item instead of O(n) — cmdk calls `filter` once per CommandItem
    // per keystroke, so without memoisation it was O(n²) on every keystroke.
    const itemById = useMemo(() => {
        const map = new Map<string, T>();
        for (const item of items) map.set(getId(item), item);
        return map;
    }, [items, getId]);

    const filter = useCallback(
        (value: string, search: string) => {
            const item = itemById.get(value);
            if (!item) return 0;
            return matchesSearch(item, search) ? 1 : 0;
        },
        [itemById, matchesSearch]
    );

    const handleSelect = (item: T) => {
        setInternalOpen(false);
        onSelect(item);
        onOpenChange?.(false);
    };

    const handleOpenChange = (newOpen: boolean) => {
        setInternalOpen(newOpen);
        onOpenChange?.(newOpen);
    };

    // The popover trigger is a `role="combobox"` <div> (not a native
    // <button>), so the browser does NOT synthesize a click from Enter /
    // Space the way it would for a button — Radix's PopoverTrigger only
    // toggles on pointer clicks. Without this handler the trigger is
    // reachable by Tab (tabIndex={0}) but cannot be activated by keyboard,
    // leaving keyboard-only users unable to open the picker (e.g. the
    // Theme / Language / Map-style rows in SettingsPanel). Wire Enter and
    // Space to toggle the popover explicitly.
    const handleTriggerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === `Enter` || event.key === ` `) {
            event.preventDefault();
            handleOpenChange(!open);
        }
    };

    const command = (
        // `defaultValue` is set to a sentinel that doesn't match any item.
        // cmdk auto-selects its first item on mount and calls
        // `scrollIntoView({block:"nearest"})` on it, which scrolls the
        // nearest ancestor scroll container — when the picker is rendered
        // mid-page (e.g. inside a doc-page example) that jumps the
        // surrounding page away from the top. With a non-matching default,
        // cmdk leaves nothing selected on mount and only scrolls in
        // response to user input (typing / arrow keys), which is desired.
        <Command filter={filter} defaultValue={CMDK_NO_INITIAL_SELECTION}>
            <CommandInput
                ref={inputRef}
                placeholder={placeholder}
                {...ignoreCredentialManagersProps}
                className={`[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none`}
            />
            <CommandList>
                <CommandEmpty className={`select-none py-6 text-center text-sm`}>
                    {emptyText}
                </CommandEmpty>
                <CommandGroup>
                    {items.map((item) => {
                        const id = getId(item);
                        const isSelected = selected ? getId(selected) === id : false;
                        return (
                            <CommandItem
                                key={id}
                                value={id}
                                className={`cursor-pointer gap-2`}
                                onSelect={() => handleSelect(item)}
                            >
                                {renderItemContent(item)}
                                <Check
                                    className={cn(
                                        `ml-auto h-4 w-4`,
                                        isSelected ? `opacity-100` : `opacity-0`
                                    )}
                                />
                            </CommandItem>
                        );
                    })}
                </CommandGroup>
            </CommandList>
        </Command>
    );

    if (standalone) {
        return (
            <div ref={ref} className={cn(`w-full`, className)} style={style}>
                {command}
            </div>
        );
    }

    const triggerContent = selected
        ? (renderTriggerContent ?? renderItemContent)(selected)
        : emptyTrigger;

    return (
        <Popover modal open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <div
                    // Defaults that make the raw <div> a first-class,
                    // keyboard-operable control. These are declared BEFORE
                    // `{...triggerProps}` so a parent `<DropdownMenuItem
                    // asChild>` (which forwards `role="menuitem"`, its own
                    // `tabIndex`, keyboard handlers, …) still wins — the
                    // dropdown owns keyboard nav in that case. When used
                    // standalone (SettingsPanel picker rows) triggerProps is
                    // empty, so these defaults make the trigger reachable via
                    // Tab and activatable with Enter / Space. Radix's
                    // PopoverTrigger merges `aria-expanded`, `aria-controls`,
                    // and `aria-haspopup="dialog"` on top via the Slot.
                    role={`combobox`}
                    tabIndex={0}
                    onKeyDown={handleTriggerKeyDown}
                    {...triggerProps}
                    ref={ref}
                    className={cn(
                        // Padding matches the surrounding DropdownMenuItem
                        // (px-2 py-1.5) so the hover background lines up
                        // exactly with the highlight of sibling items in a
                        // dropdown menu.
                        `flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring`,
                        className
                    )}
                    style={style}
                    title={triggerTitle}
                >
                    {triggerContent}
                    <ChevronsUpDown className={`ml-auto h-4 w-4 opacity-50`} />
                </div>
            </PopoverTrigger>
            <PopoverContent
                className={cn(`w-[260px] p-0`, popoverContentClassName)}
            >
                {command}
            </PopoverContent>
        </Popover>
    );
};

const SearchSelectPicker = forwardRef(SearchSelectPickerInner) as <T>(
    props: SearchSelectPickerProps<T> & { ref?: ForwardedRef<HTMLDivElement> }
) => ReturnType<typeof SearchSelectPickerInner>;

export default SearchSelectPicker;
export { SearchSelectPicker };
