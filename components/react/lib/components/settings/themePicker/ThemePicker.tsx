import SearchSelectPicker from "@/components/input/searchSelectPicker/SearchSelectPicker";
import { useMows } from "@/lib/mowsContext/MowsContext";
import { type MowsTheme } from "@/lib/themes";
import { Monitor, Moon, Sun } from "lucide-react";
import * as React from "react";
import { forwardRef, useSyncExternalStore } from "react";

interface ThemePickerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, `onSelect`> {
    readonly defaultOpen?: boolean;
    /** Fired only when the user picks a theme. Popover open/close is
     * reported separately via `onOpenChange` — this is never called with
     * `undefined` on a bare dismiss. */
    readonly onValueChange?: (value: MowsTheme) => void;
    /** Fired whenever the popover opens (`true`) or closes (`false`). */
    readonly onOpenChange?: (open: boolean) => void;
    readonly standalone?: boolean;
}

// Subscribe to the OS colour-scheme preference so the "(dark)"/"(light)"
// system hint stays live if the user flips their OS theme while the picker
// is open. Reading `matchMedia(...).matches` directly in render is not
// reactive and violates React's render-purity contract.
const SYSTEM_DARK_QUERY = `(prefers-color-scheme: dark)`;

const subscribeSystemTheme = (onChange: () => void): (() => void) => {
    if (typeof window === `undefined` || !window.matchMedia) return () => undefined;
    const mq = window.matchMedia(SYSTEM_DARK_QUERY);
    mq.addEventListener(`change`, onChange);
    return () => mq.removeEventListener(`change`, onChange);
};

const getSystemThemeSnapshot = (): `dark` | `light` =>
    typeof window !== `undefined` && window.matchMedia?.(SYSTEM_DARK_QUERY).matches
        ? `dark`
        : `light`;

const getSystemThemeServerSnapshot = (): `dark` | `light` => `light`;

const getThemeIcon = (themeId: string) => {
    switch (themeId) {
        case `light`:
            return <Sun className={`h-4 w-4`} />;
        case `dark`:
            return <Moon className={`h-4 w-4`} />;
        case `system`:
        default:
            return <Monitor className={`h-4 w-4`} />;
    }
};

const ThemePicker = forwardRef<HTMLDivElement, ThemePickerProps>(
    (
        {
            className,
            style,
            defaultOpen = false,
            onValueChange,
            onOpenChange,
            standalone = false,
            ...rest
        },
        ref
    ) => {
        const { t, currentTheme, setTheme, themes } = useMows();

        const systemTheme = useSyncExternalStore(
            subscribeSystemTheme,
            getSystemThemeSnapshot,
            getSystemThemeServerSnapshot
        );

        const systemThemeLabel =
            systemTheme === `dark` ? t.themePicker.systemThemeDark : t.themePicker.systemThemeLight;

        const renderItemContent = (theme: MowsTheme) => (
            <>
                {getThemeIcon(theme.id)}
                <span className={`font-medium`}>{theme.name}</span>
                {theme.id === `system` && (
                    <span className={`text-xs text-muted-foreground opacity-60`}>
                        ({systemThemeLabel})
                    </span>
                )}
            </>
        );

        return (
            <SearchSelectPicker<MowsTheme>
                {...rest}
                ref={ref}
                items={themes}
                selected={currentTheme}
                getId={(theme) => theme.id}
                matchesSearch={(theme, search) =>
                    theme.name.toLowerCase().includes(search.toLowerCase())
                }
                renderItemContent={renderItemContent}
                onSelect={(theme) => {
                    setTheme(theme);
                    onValueChange?.(theme);
                }}
                onOpenChange={onOpenChange}
                placeholder={t.themePicker.selectTheme}
                emptyText={t.themePicker.noThemeFound}
                triggerTitle={t.themePicker.selectTheme}
                standalone={standalone}
                defaultOpen={defaultOpen}
                autoFocus={standalone}
                className={className}
                style={style}
                popoverContentClassName={`w-[220px]`}
            />
        );
    }
);

ThemePicker.displayName = `ThemePicker`;

export default ThemePicker;
