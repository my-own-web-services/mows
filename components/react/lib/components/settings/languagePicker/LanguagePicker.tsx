import SearchSelectPicker from "@/components/input/searchSelectPicker/SearchSelectPicker";
import { type Language } from "@/lib/languages";
import { useMows } from "@/lib/mowsContext/MowsContext";
import * as React from "react";
import { forwardRef } from "react";

interface LanguagePickerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, `onSelect`> {
    /** Fired only when the user picks a language. Popover open/close is
     * reported separately via `onOpenChange` — this is never called with
     * `undefined` on a bare dismiss. */
    readonly onValueChange?: (value: Language) => void;
    /** Fired whenever the popover opens (`true`) or closes (`false`). */
    readonly onOpenChange?: (open: boolean) => void;
    readonly defaultOpen?: boolean;
    readonly standalone?: boolean;
    readonly autoFocus?: boolean;
}

const LanguagePicker = forwardRef<HTMLDivElement, LanguagePickerProps>(
    (
        {
            className,
            style,
            onValueChange,
            onOpenChange,
            defaultOpen = false,
            standalone = false,
            autoFocus = false,
            // Unrecognized props are forwarded onto the popover trigger div
            // so a parent `<DropdownMenuItem asChild>` can merge `role`,
            // `onSelect`, focus / keyboard handlers, etc. all the way down.
            ...rest
        },
        ref
    ) => {
        const { setLanguage, t, currentLanguage, languages } = useMows();

        const browserLanguage = navigator.language ?? navigator.languages?.[0] ?? `en-US`;

        const renderRow = (language: Language, options: { inPopover: boolean }) => (
            <>
                {/* aria-hidden: the adjacent originalName already names the language */}
                <span className={`text-lg leading-none`} aria-hidden={true}>{language.emoji}</span>
                <div className={`flex flex-col`}>
                    <div className={`flex items-center gap-2`}>
                        <span className={`font-medium`}>{language.originalName}</span>
                        {options.inPopover && language.code === browserLanguage && (
                            // system tag only inside the popover list, not on
                            // the trigger row — outside the popover it would
                            // collide with the ThemePicker's "System" theme name
                            // when both pickers share a parent (e.g. the PrimaryMenu
                            // dropdown), confusing accessibility tooling.
                            <span className={`text-xs text-muted-foreground opacity-60`}>
                                {t.languagePicker.systemLanguage}
                            </span>
                        )}
                    </div>
                    {options.inPopover && (
                        <span className={`text-xs text-muted-foreground`}>
                            {language.englishName}
                        </span>
                    )}
                </div>
            </>
        );

        return (
            <SearchSelectPicker<Language>
                {...rest}
                ref={ref}
                items={languages}
                selected={currentLanguage ?? undefined}
                getId={(lang) => lang.code}
                matchesSearch={(lang, search) => {
                    const s = search.toLowerCase();
                    return (
                        lang.englishName.toLowerCase().includes(s) ||
                        lang.originalName.toLowerCase().includes(s)
                    );
                }}
                renderItemContent={(lang) => renderRow(lang, { inPopover: true })}
                renderTriggerContent={(lang) => renderRow(lang, { inPopover: false })}
                onSelect={(lang) => {
                    setLanguage(lang);
                    onValueChange?.(lang);
                }}
                onOpenChange={onOpenChange}
                placeholder={t.languagePicker.selectLanguage}
                emptyText={t.languagePicker.noLanguageFound}
                triggerTitle={t.languagePicker.selectLanguage}
                emptyTrigger={<span>{t.languagePicker.selectLanguage}</span>}
                standalone={standalone}
                defaultOpen={defaultOpen}
                autoFocus={standalone ? autoFocus : false}
                className={className}
                style={style}
                popoverContentClassName={`w-[240px]`}
            />
        );
    }
);

LanguagePicker.displayName = `LanguagePicker`;

export default LanguagePicker;
