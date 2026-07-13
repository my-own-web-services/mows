import { Search, X } from "lucide-react";
import {
    forwardRef,
    memo,
    useCallback,
    useContext,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
    type ChangeEvent,
    type KeyboardEvent
} from "react";
import { cn } from "@/lib/utils";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { scrollBehaviorForMotionPreference } from "@/lib/motion";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger
} from "../../ui/dropdown-menu";
import {
    applySkinTone,
    emojisInCategory,
    EMOJI_CATEGORIES,
    EMOJI_DATA,
    loadEmojiLocale,
    searchEmojis,
    SKIN_TONE_MODIFIERS,
    type EmojiCategoryId,
    type EmojiEntry,
    type EmojiLocaleOverlay,
    type SkinToneIndex
} from "./emojiData";
import {
    DEFAULT_EMOJI_PICKER_STRINGS,
    type EmojiPickerProps,
    type EmojiPickerStrings
} from "./types";

const DEFAULT_HEIGHT = 360;
const DEFAULT_COLUMNS = 9;
const DEFAULT_MAX_RECENT = 24;
const DEFAULT_STORAGE_PREFIX = `mows-emoji-picker`;

export interface EmojiPickerHandle {
    readonly focusSearch: () => void;
    readonly clearSearch: () => void;
}

const mergeStrings = (
    partial: Partial<EmojiPickerStrings> | undefined
): EmojiPickerStrings => {
    if (!partial) return DEFAULT_EMOJI_PICKER_STRINGS;
    return {
        ...DEFAULT_EMOJI_PICKER_STRINGS,
        ...partial,
        categoryNames: {
            ...DEFAULT_EMOJI_PICKER_STRINGS.categoryNames,
            ...(partial.categoryNames ?? {})
        }
    };
};

/**
 * Read + parse a JSON value from localStorage. `validate` is a runtime type
 * guard: a stored value that parses but fails the guard (e.g. a `recents` key
 * that holds an object instead of a string array because another tab / an
 * older build wrote a different shape) is discarded in favour of `fallback`
 * rather than handed back as a lie. Without it a corrupt `recents` blob would
 * survive the `as T` cast and crash the first `.map` over it.
 */
const readJson = <T,>(
    key: string,
    fallback: T,
    validate?: (value: unknown) => value is T
): T => {
    if (typeof window === `undefined`) return fallback;
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed: unknown = JSON.parse(raw);
        if (validate && !validate(parsed)) return fallback;
        return parsed as T;
    } catch {
        // Corrupted or unavailable storage — treat as empty rather than
        // tearing down the whole picker.
        return fallback;
    }
};

const isStringArray = (value: unknown): value is ReadonlyArray<string> =>
    Array.isArray(value) && value.every((item) => typeof item === `string`);

const isNumber = (value: unknown): value is number => typeof value === `number`;

const writeJson = (key: string, value: unknown): void => {
    if (typeof window === `undefined`) return;
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Quota exhaustion or private-mode lockout — silently ignore.
    }
};

const SKIN_TONE_SWATCHES: ReadonlyArray<{ tone: SkinToneIndex; emoji: string }> = [
    { tone: 0, emoji: `✋` },
    { tone: 1, emoji: `✋🏻` },
    { tone: 2, emoji: `✋🏼` },
    { tone: 3, emoji: `✋🏽` },
    { tone: 4, emoji: `✋🏾` },
    { tone: 5, emoji: `✋🏿` }
];

// The set of real category ids used to validate the scroll-spy result before
// it is committed to `activeCategory`. The recents pseudo-section carries
// `data-category-section="recent"`, which is NOT an `EmojiCategoryId`; without
// this guard the scroll handler could set `activeCategory` to `"recent"`, a
// value no tab represents, leaving the whole tab strip visually deselected.
const CATEGORY_ID_SET: ReadonlySet<string> = new Set(
    EMOJI_CATEGORIES.map((cat) => cat.id)
);

interface EmojiCellProps {
    readonly entry: EmojiEntry;
    readonly cellKey: string;
    /** Final glyph to render (skin-tone already applied where applicable). */
    readonly display: string;
    /** Localized accessible name (`title` / `aria-label`). */
    readonly name: string;
    readonly isRoving: boolean;
    readonly onSelect: (entry: EmojiEntry) => void;
    readonly onFocusCell: (key: string) => void;
}

// Memoized grid cell. There are ~1900 of these mounted at once, so re-rendering
// all of them on every unrelated state change (a search keystroke transition,
// the scroll-spy updating `activeCategory`, opening the tone menu) is the main
// cost of the picker. React.memo keyed on the primitive props means a cell only
// reconciles when its own glyph / name / roving state actually changes.
const EmojiCell = memo((props: EmojiCellProps) => {
    const { entry, cellKey, display, name, isRoving, onSelect, onFocusCell } = props;
    return (
        <button
            key={cellKey}
            type={`button`}
            data-testid={`emoji-cell`}
            data-emoji={entry.char}
            data-category={entry.category}
            data-cell-key={cellKey}
            title={name}
            aria-label={name}
            // Roving tabindex: exactly one cell sits in the tab order at a
            // time; the rest are reachable only via the arrow keys handled
            // on the scroll container. Focusing a cell (via Tab or an arrow
            // move) promotes it to the roving cell.
            tabIndex={isRoving ? 0 : -1}
            onFocus={() => onFocusCell(cellKey)}
            // mousedown.preventDefault keeps focus from moving to the
            // cell button on click — which prevented the surrounding
            // doc-page / chat-surface ScrollArea from scrolling the
            // newly-focused button into view. The onClick handler
            // still fires because the click event isn't suppressed.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelect(entry)}
            className={cn(
                `hover:bg-accent flex aspect-square items-center justify-center rounded-md text-xl leading-none focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring`
            )}
        >
            {display}
        </button>
    );
});
EmojiCell.displayName = `EmojiCell`;

const EmojiPicker = forwardRef<EmojiPickerHandle, EmojiPickerProps>((props, ref) => {
    const {
        onSelect,
        onClose,
        hideRecent,
        hideSearch,
        hideSkinTone,
        skinTone: controlledSkinTone,
        onSkinToneChange,
        columns = DEFAULT_COLUMNS,
        maxRecent = DEFAULT_MAX_RECENT,
        storagePrefix: storagePrefixProp,
        strings: stringsProp,
        locale,
        className,
        style,
        height = DEFAULT_HEIGHT
    } = props;

    // Namespacing follows the library convention: when the caller does not pass
    // an explicit `storagePrefix`, derive it from the surrounding
    // `<MowsProvider storagePrefix>` so two apps on the same origin keep
    // separate recents + skin-tone preferences. Only outside a provider do we
    // fall back to the fixed cross-app constant. An explicit `null` disables
    // persistence entirely (and is honoured verbatim).
    const mowsContext = useContext(MowsContext);
    const storagePrefix =
        storagePrefixProp === undefined
            ? mowsContext
                ? `${mowsContext.storagePrefix}-emoji-picker`
                : DEFAULT_STORAGE_PREFIX
            : storagePrefixProp;

    const strings = useMemo(() => mergeStrings(stringsProp), [stringsProp]);

    // Lazily-loaded localized name/keyword overlay for the active `locale`.
    // Null = English-only (the default). Loading is async + code-split, so the
    // German chunk is only fetched when a German locale is actually requested.
    const [localeOverlay, setLocaleOverlay] = useState<EmojiLocaleOverlay | null>(
        null
    );
    useEffect(() => {
        let cancelled = false;
        if (!locale) {
            setLocaleOverlay(null);
            return;
        }
        void loadEmojiLocale(locale).then((overlay) => {
            if (!cancelled) setLocaleOverlay(overlay);
        });
        return () => {
            cancelled = true;
        };
    }, [locale]);

    const localizedName = useCallback(
        (entry: EmojiEntry): string =>
            localeOverlay?.names.get(entry.char) ?? entry.name,
        [localeOverlay]
    );

    const recentKey = storagePrefix ? `${storagePrefix}-recent` : null;
    const skinKey = storagePrefix ? `${storagePrefix}-skin` : null;

    const [recents, setRecents] = useState<ReadonlyArray<string>>(() =>
        recentKey ? readJson<ReadonlyArray<string>>(recentKey, [], isStringArray) : []
    );
    const [internalSkinTone, setInternalSkinTone] = useState<SkinToneIndex>(() => {
        if (controlledSkinTone !== undefined) return controlledSkinTone;
        if (!skinKey) return 0;
        const raw = readJson<number>(skinKey, 0, isNumber);
        if (raw >= 0 && raw <= 5) return raw as SkinToneIndex;
        return 0;
    });
    const skinTone = controlledSkinTone ?? internalSkinTone;

    const setSkinTone = useCallback(
        (next: SkinToneIndex) => {
            if (controlledSkinTone === undefined) setInternalSkinTone(next);
            onSkinToneChange?.(next);
            if (skinKey) writeJson(skinKey, next);
        },
        [controlledSkinTone, onSkinToneChange, skinKey]
    );

    const [query, setQuery] = useState(``);
    const [activeCategory, setActiveCategory] = useState<EmojiCategoryId>(`smileys`);
    // Roving-tabindex key: the single grid cell that is in the tab order. Every
    // other cell is `tabIndex={-1}` and only reachable via the arrow keys, so a
    // keyboard user tabs into the grid once (not through ~1900 cells) and then
    // navigates two-dimensionally. `null` falls back to the first rendered cell.
    const [rovingKey, setRovingKey] = useState<string | null>(null);
    const searchRef = useRef<HTMLInputElement | null>(null);
    const scrollRef = useRef<HTMLDivElement | null>(null);

    useImperativeHandle(
        ref,
        () => ({
            focusSearch: () => searchRef.current?.focus(),
            clearSearch: () => setQuery(``)
        }),
        []
    );

    // Lookup table: char -> entry so we can resolve "recent" strings back
    // to their skin-tone-capable metadata when re-rendering the recents
    // row at a different tone setting.
    const entriesByChar = useMemo(() => {
        const map = new Map<string, EmojiEntry>();
        for (const e of EMOJI_DATA) map.set(e.char, e);
        return map;
    }, []);

    const searchResults = useMemo(
        () => searchEmojis(query, localeOverlay),
        [query, localeOverlay]
    );

    // When the visible set of cells changes (a new query, or clearing it) the
    // previously-roving key may no longer be rendered. Reset to `null` so the
    // fallback (first rendered cell) always keeps exactly one tab stop.
    useEffect(() => {
        setRovingKey(null);
    }, [query]);

    const handleSelect = useCallback(
        (entry: EmojiEntry) => {
            const final = entry.hasSkinTone ? applySkinTone(entry.char, skinTone) : entry.char;
            onSelect(final, entry);
            if (!recentKey) return;
            // Most-recently-used: dedupe by base char, push to front,
            // truncate. Skin-tone variants share a row so the recents
            // strip doesn't get cluttered with the same hand at different
            // tones.
            setRecents((prev) => {
                const filtered = prev.filter((c) => c !== entry.char);
                const next = [entry.char, ...filtered].slice(0, maxRecent);
                writeJson(recentKey, next);
                return next;
            });
        },
        [maxRecent, onSelect, recentKey, skinTone]
    );

    const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        // Escape is handled on the picker root (see handleRootKeyDown) so it
        // works from any focused descendant — grid cell, category tab, or the
        // skin-tone trigger — not only the search input. The event bubbles
        // there from here.
        if (e.key === `Enter`) {
            const first = searchResults[0];
            if (first) {
                e.preventDefault();
                handleSelect(first);
            }
        }
    };

    // Escape from anywhere inside the picker: clear a non-empty search query
    // first (when the search input is present), otherwise dismiss via onClose.
    // Lives on the root so focus on a grid cell / tab / tone trigger honours
    // the documented onClose contract — not just focus in the search box.
    const handleRootKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== `Escape`) return;
        e.preventDefault();
        if (!hideSearch && query.length > 0) {
            setQuery(``);
            return;
        }
        onClose?.();
    };

    const renderEmojiButton = (
        entry: EmojiEntry,
        key: string,
        isRoving: boolean
    ) => (
        <EmojiCell
            key={key}
            entry={entry}
            cellKey={key}
            display={entry.hasSkinTone ? applySkinTone(entry.char, skinTone) : entry.char}
            name={localizedName(entry)}
            isRoving={isRoving}
            onSelect={handleSelect}
            onFocusCell={setRovingKey}
        />
    );

    const showRecents = !hideRecent && query.length === 0 && recents.length > 0;
    const showSearchResults = query.length > 0;

    const gridStyle = useMemo(
        () => ({ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }),
        [columns]
    );

    // Scroll the picker's own container — never `Element.scrollIntoView`,
    // which walks up scrollable ancestors and ends up scrolling whatever
    // page hosts the picker (e.g. a doc page or chat surface). We compute
    // the target offset against the container's bounding rect and call
    // `container.scrollTo` directly so the surrounding page stays put.
    const scrollCategoryIntoView = useCallback((id: EmojiCategoryId) => {
        const container = scrollRef.current;
        if (!container) return;
        const node = container.querySelector<HTMLElement>(
            `[data-category-section="${id}"]`
        );
        if (!node) return;
        const containerTop = container.getBoundingClientRect().top;
        const nodeTop = node.getBoundingClientRect().top;
        const target = container.scrollTop + (nodeTop - containerTop);
        // Respect prefers-reduced-motion: fall back to an instant jump instead
        // of the smooth animation when the user asked for reduced motion.
        container.scrollTo({ top: target, behavior: scrollBehaviorForMotionPreference() });
    }, []);

    // Update the active tab as the user scrolls so the highlighted
    // category always matches what's actually visible. We look for the
    // section header that's just below the scroll container's top edge.
    // Crucially: scrolling NEVER re-triggers a scroll — the tab indicator
    // is read-only here. Only an explicit category-tab click runs
    // scrollCategoryIntoView; otherwise the user-scroll → setActive →
    // scroll-into-view → user-scroll loop would fight every gesture.
    // rAF handle so bursts of scroll events coalesce into one layout-reading
    // pass per frame instead of running getBoundingClientRect() over every
    // section on each individual scroll event.
    const scrollRafRef = useRef<number | null>(null);
    const measureActiveCategory = useCallback(() => {
        if (showSearchResults) return;
        const container = scrollRef.current;
        if (!container) return;
        // Exclude the recents pseudo-section from the scroll-spy: it is not a
        // real category and has no tab, so letting it win would deselect the
        // whole tab strip. We also validate the id against the known category
        // set before committing, so the cast can never smuggle a non-category
        // value into `activeCategory`.
        const headers = container.querySelectorAll<HTMLElement>(
            `[data-category-section]:not([data-category-section="recent"])`
        );
        const top = container.getBoundingClientRect().top;
        let current: EmojiCategoryId | null = null;
        for (const node of Array.from(headers)) {
            const rect = node.getBoundingClientRect();
            if (rect.top - top <= 8) {
                const id = node.dataset.categorySection;
                if (id && CATEGORY_ID_SET.has(id)) current = id as EmojiCategoryId;
            } else {
                break;
            }
        }
        if (current && current !== activeCategory) {
            setActiveCategory(current);
        }
    }, [activeCategory, showSearchResults]);

    // Update the active tab as the user scrolls so the highlighted category
    // always matches what's actually visible, throttled to one measurement per
    // animation frame.
    const handleScroll = useCallback(() => {
        if (scrollRafRef.current !== null) return;
        scrollRafRef.current = requestAnimationFrame(() => {
            scrollRafRef.current = null;
            measureActiveCategory();
        });
    }, [measureActiveCategory]);

    useEffect(
        () => () => {
            if (scrollRafRef.current !== null) {
                cancelAnimationFrame(scrollRafRef.current);
            }
        },
        []
    );

    // The cell key that should hold the single roving tab stop. Falls back to
    // the first rendered cell (whatever is currently visible: search results,
    // then recents, then the first non-empty category) so the grid always has
    // exactly one Tab entry point even before any cell has been focused.
    const firstCellKey = useMemo<string | null>(() => {
        if (showSearchResults) {
            const first = searchResults[0];
            return first ? `s:${first.char}` : null;
        }
        if (showRecents) {
            const first = recents
                .map((c) => entriesByChar.get(c))
                .find((e): e is EmojiEntry => e !== undefined);
            if (first) return `r:${first.char}`;
        }
        for (const cat of EMOJI_CATEGORIES) {
            const entries = emojisInCategory(cat.id);
            if (entries.length > 0) return `${cat.id}:${entries[0]!.char}`;
        }
        return null;
    }, [showSearchResults, searchResults, showRecents, recents, entriesByChar]);

    const effectiveRovingKey = rovingKey ?? firstCellKey;

    // Two-dimensional arrow-key navigation over the flat DOM order of cells
    // (recents → categories, or the search-results grid). Home/End jump to the
    // first/last cell; PageUp/PageDown move by five rows. The handler lives on
    // the scroll container so key events from any focused cell bubble to it.
    const handleGridKeyDown = useCallback(
        (event: KeyboardEvent<HTMLDivElement>) => {
            const NAV_KEYS = [
                `ArrowRight`,
                `ArrowLeft`,
                `ArrowDown`,
                `ArrowUp`,
                `Home`,
                `End`,
                `PageDown`,
                `PageUp`
            ];
            if (!NAV_KEYS.includes(event.key)) return;
            const container = scrollRef.current;
            if (!container) return;
            const cells = Array.from(
                container.querySelectorAll<HTMLButtonElement>(
                    `[data-testid="emoji-cell"]`
                )
            );
            if (cells.length === 0) return;
            const current = cells.indexOf(
                document.activeElement as HTMLButtonElement
            );
            event.preventDefault();
            if (current === -1) {
                cells[0]?.focus();
                return;
            }
            const cols = Math.max(1, columns);
            const page = cols * 5;
            const last = cells.length - 1;
            let next = current;
            switch (event.key) {
                case `ArrowRight`:
                    next = Math.min(current + 1, last);
                    break;
                case `ArrowLeft`:
                    next = Math.max(current - 1, 0);
                    break;
                case `ArrowDown`:
                    next = Math.min(current + cols, last);
                    break;
                case `ArrowUp`:
                    next = Math.max(current - cols, 0);
                    break;
                case `Home`:
                    next = 0;
                    break;
                case `End`:
                    next = last;
                    break;
                case `PageDown`:
                    next = Math.min(current + page, last);
                    break;
                case `PageUp`:
                    next = Math.max(current - page, 0);
                    break;
            }
            cells[next]?.focus();
        },
        [columns]
    );

    return (
        <div
            data-testid={`emoji-picker`}
            onKeyDown={handleRootKeyDown}
            className={cn(
                `EmojiPicker bg-card text-card-foreground flex w-full max-w-[320px] flex-col overflow-hidden rounded-md border shadow-sm`,
                className
            )}
            style={{ height: `${height}px`, ...style }}
        >
            {!hideSearch && (
                <div className={`relative border-b p-2`}>
                    <Search
                        aria-hidden
                        // Logical inline-start position so the icon sits at the
                        // start of the text flow and mirrors under dir="rtl".
                        className={`text-muted-foreground pointer-events-none absolute top-1/2 start-4 h-3.5 w-3.5 -translate-y-1/2`}
                    />
                    <Input
                        ref={searchRef}
                        data-testid={`emoji-picker-search`}
                        value={query}
                        onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        placeholder={strings.searchPlaceholder}
                        aria-label={strings.searchAriaLabel}
                        // Logical padding (start = magnifier, end = clear
                        // button) so the row mirrors correctly in RTL.
                        className={`h-8 pe-8 ps-7 text-sm`}
                    />
                    {query.length > 0 && (
                        <Button
                            type={`button`}
                            variant={`ghost`}
                            size={`icon-sm`}
                            data-testid={`emoji-picker-clear`}
                            aria-label={strings.clearSearch}
                            title={strings.clearSearch}
                            onClick={() => setQuery(``)}
                            // Logical inline-end position; icon-sm (32px) gives a
                            // usable hit area (was a bare 14px glyph).
                            className={`text-muted-foreground hover:text-foreground absolute top-1/2 end-2 -translate-y-1/2`}
                        >
                            <X />
                        </Button>
                    )}
                </div>
            )}

            {!showSearchResults && (
                <div
                    data-testid={`emoji-picker-categories`}
                    className={`flex shrink-0 items-center justify-between border-b px-1`}
                >
                    {/* Not an ARIA tablist: the category buttons are toggle
                        buttons (aria-pressed) that scroll the grid to a
                        section, not tabs that swap panels. Modelling them as a
                        real tablist would demand roving tabindex + arrow-key
                        nav + a wired tabpanel; a labelled group of toggle
                        buttons is the honest, fully-implemented semantic. */}
                    <div
                        role={`group`}
                        aria-label={strings.categoriesAriaLabel}
                        className={`flex flex-1 items-center`}
                    >
                        {EMOJI_CATEGORIES.map((cat) => {
                            const selected = cat.id === activeCategory;
                            return (
                                <button
                                    key={cat.id}
                                    type={`button`}
                                    aria-pressed={selected}
                                    aria-label={strings.categoryNames[cat.id]}
                                    title={strings.categoryNames[cat.id]}
                                    data-testid={`emoji-picker-category`}
                                    data-category={cat.id}
                                    // Suppress focus on click — see the
                                    // matching note on emoji cells.
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                        // Tab clicks both set the active
                                        // state and scroll the picker's
                                        // internal container — see
                                        // scrollCategoryIntoView for the
                                        // reason we don't use
                                        // Element.scrollIntoView.
                                        setActiveCategory(cat.id);
                                        scrollCategoryIntoView(cat.id);
                                    }}
                                    className={cn(
                                        `flex h-8 flex-1 items-center justify-center rounded-sm text-base transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring`,
                                        selected
                                            ? `text-foreground bg-accent`
                                            : `text-muted-foreground hover:text-foreground hover:bg-accent/60`
                                    )}
                                >
                                    {cat.iconEmoji}
                                </button>
                            );
                        })}
                    </div>
                    {!hideSkinTone && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    size={`icon-sm`}
                                    variant={`ghost`}
                                    aria-label={strings.skinToneAriaLabel}
                                    title={strings.skinToneAriaLabel}
                                    data-testid={`emoji-picker-skin-tone-trigger`}
                                    className={`shrink-0 text-base`}
                                >
                                    {applySkinTone(`✋`, skinTone)}
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                align={`end`}
                                data-testid={`emoji-picker-skin-tone-menu`}
                            >
                                {/* RadioGroup gives each option role
                                    menuitemradio + aria-checked and an
                                    indicator dot, so the current tone is
                                    conveyed by more than background colour;
                                    the text label names it in the app
                                    language. */}
                                <DropdownMenuRadioGroup
                                    value={String(skinTone)}
                                    onValueChange={(value) =>
                                        setSkinTone(Number(value) as SkinToneIndex)
                                    }
                                >
                                    {SKIN_TONE_SWATCHES.map((sw) => (
                                        <DropdownMenuRadioItem
                                            key={sw.tone}
                                            value={String(sw.tone)}
                                            data-testid={`emoji-picker-skin-tone-option`}
                                            data-tone={sw.tone}
                                            className={`gap-2`}
                                        >
                                            <span className={`text-base`}>{sw.emoji}</span>
                                            <span>{strings.skinToneNames[sw.tone]}</span>
                                        </DropdownMenuRadioItem>
                                    ))}
                                </DropdownMenuRadioGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
            )}

            <div
                ref={scrollRef}
                onScroll={handleScroll}
                onKeyDown={handleGridKeyDown}
                // NB: kein Top-Padding auf dem Scrollport. Browser verankern
                // `position: sticky; top: 0` an der Content-Box-Oberkante, also
                // UNTER einem etwaigen padding-top – das hinterlässt sonst einen
                // Spalt über der klebenden Kategorie-Überschrift, durch den die
                // scrollenden Emojis blitzen. Der obere Abstand sitzt deshalb am
                // Inhalt (pt-2), damit die Überschriften bündig oben kleben.
                className={`flex-1 overflow-y-auto px-2 pb-2`}
                data-testid={`emoji-picker-scroll`}
            >
                {showSearchResults ? (
                    searchResults.length === 0 ? (
                        <div
                            data-testid={`emoji-picker-no-results`}
                            className={`text-muted-foreground p-4 text-center text-sm`}
                        >
                            {strings.noResults}
                        </div>
                    ) : (
                        <div
                            data-testid={`emoji-picker-search-results`}
                            className={`grid gap-1 pt-2`}
                            style={gridStyle}
                        >
                            {searchResults.map((e) => {
                                const key = `s:${e.char}`;
                                return renderEmojiButton(
                                    e,
                                    key,
                                    key === effectiveRovingKey
                                );
                            })}
                        </div>
                    )
                ) : (
                    <div className={`flex flex-col gap-3 pt-2`}>
                        {showRecents && (
                            <section
                                data-category-section={`recent`}
                                data-testid={`emoji-picker-recents`}
                            >
                                <h3
                                    className={`text-muted-foreground sticky top-0 z-10 mb-1 bg-card px-1 text-[10px] font-medium tracking-wide uppercase`}
                                >
                                    {strings.recent}
                                </h3>
                                <div
                                    data-testid={`emoji-picker-grid`}
                                    className={`grid gap-1`}
                                    style={gridStyle}
                                >
                                    {recents
                                        .map((c) => entriesByChar.get(c))
                                        .filter((e): e is EmojiEntry => e !== undefined)
                                        .map((e) => {
                                            const key = `r:${e.char}`;
                                            return renderEmojiButton(
                                                e,
                                                key,
                                                key === effectiveRovingKey
                                            );
                                        })}
                                </div>
                            </section>
                        )}
                        {EMOJI_CATEGORIES.map((cat) => {
                            const entries = emojisInCategory(cat.id);
                            return (
                                <section
                                    key={cat.id}
                                    data-category-section={cat.id}
                                    data-testid={`emoji-picker-section`}
                                >
                                    <h3
                                        className={`text-muted-foreground sticky top-0 z-10 mb-1 bg-card px-1 text-[10px] font-medium tracking-wide uppercase`}
                                    >
                                        {strings.categoryNames[cat.id]}
                                    </h3>
                                    <div
                                        data-testid={`emoji-picker-grid`}
                                        className={`grid gap-1`}
                                        style={gridStyle}
                                    >
                                        {entries.map((e) => {
                                            const key = `${cat.id}:${e.char}`;
                                            return renderEmojiButton(
                                                e,
                                                key,
                                                key === effectiveRovingKey
                                            );
                                        })}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
});

EmojiPicker.displayName = `EmojiPicker`;

export default EmojiPicker;
export { SKIN_TONE_MODIFIERS };
