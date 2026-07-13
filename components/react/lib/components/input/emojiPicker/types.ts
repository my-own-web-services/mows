import type { CSSProperties } from "react";
import type {
    EmojiCategoryId,
    EmojiEntry,
    SkinToneIndex
} from "./emojiData";

export interface EmojiPickerStrings {
    readonly searchPlaceholder: string;
    readonly searchAriaLabel: string;
    readonly recent: string;
    readonly noResults: string;
    readonly skinToneAriaLabel: string;
    readonly clearSearch: string;
    readonly categoryNames: Readonly<Record<EmojiCategoryId, string>>;
    /**
     * Accessible names for the six Fitzpatrick skin-tone swatches (index 0 =
     * default / no modifier, 1–5 = light → dark). Rendered next to each swatch
     * in the tone menu so the choice is conveyed by text, not colour alone.
     */
    readonly skinToneNames: Readonly<Record<SkinToneIndex, string>>;
    /** Accessible group label for the category tab row. */
    readonly categoriesAriaLabel: string;
}

export const DEFAULT_EMOJI_PICKER_STRINGS: EmojiPickerStrings = {
    searchPlaceholder: `Search emojis…`,
    searchAriaLabel: `Search emojis`,
    recent: `Recently used`,
    noResults: `No emojis match this search.`,
    skinToneAriaLabel: `Skin tone`,
    clearSearch: `Clear search`,
    categoriesAriaLabel: `Emoji categories`,
    skinToneNames: {
        0: `Default`,
        1: `Light`,
        2: `Medium-light`,
        3: `Medium`,
        4: `Medium-dark`,
        5: `Dark`
    },
    categoryNames: {
        smileys: `Smileys & emotion`,
        people: `People & body`,
        animals: `Animals & nature`,
        food: `Food & drink`,
        activities: `Activities`,
        travel: `Travel & places`,
        objects: `Objects`,
        symbols: `Symbols`,
        flags: `Flags`
    }
};

export interface EmojiPickerProps {
    /** Fires with the selected emoji string (already skin-toned). */
    readonly onSelect: (emoji: string, entry: EmojiEntry) => void;
    /**
     * Invoked when the user presses Escape anywhere inside the picker while
     * the search input is empty (or hidden). When the search input holds a
     * query, the first Escape clears it and a second Escape then calls this.
     * Typically used to dismiss a wrapping popover.
     */
    readonly onClose?: () => void;
    /** Renders the picker without the recent-emojis row. */
    readonly hideRecent?: boolean;
    /** Renders the picker without the search bar. */
    readonly hideSearch?: boolean;
    /** Renders the picker without the skin-tone toggle. */
    readonly hideSkinTone?: boolean;
    /** Controlled skin tone. Falls back to internal state when omitted. */
    readonly skinTone?: SkinToneIndex;
    readonly onSkinToneChange?: (tone: SkinToneIndex) => void;
    /** Number of emoji columns rendered in the grid. Defaults to 9. */
    readonly columns?: number;
    /** Max number of recents kept in localStorage. Defaults to 24. */
    readonly maxRecent?: number;
    /**
     * localStorage key prefix used for recent-emoji persistence + skin
     * tone preference. Per-app namespacing keeps two different apps from
     * stomping each other's recents when both live on the same origin.
     * Set to `null` to disable persistence entirely.
     */
    readonly storagePrefix?: string | null;
    readonly strings?: Partial<EmojiPickerStrings>;
    /**
     * BCP-47 locale used to localize emoji names + the search corpus. Only the
     * primary subtag matters (`de`, `de-DE`, … all resolve to German). When set
     * to a supported non-English locale the localized dataset is lazy-loaded,
     * cell titles / aria-labels switch to the localized names, and the search
     * matches the localized keywords (unioned with English). Defaults to
     * English when omitted or unsupported. Pass the app's active language here
     * — e.g. `useMows().language`.
     */
    readonly locale?: string;
    readonly className?: string;
    readonly style?: CSSProperties;
    /** Overall height in pixels. Defaults to 360. */
    readonly height?: number;
}
