import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmojiPicker from "./EmojiPicker";
import { applySkinTone, EMOJI_DATA, loadEmojiLocale, searchEmojis } from "./emojiData";

const findCellByEmoji = (container: HTMLElement, baseChar: string): HTMLButtonElement | null => {
    // CSS attribute selectors with emoji code points are unreliable in
    // jsdom; filter via the dataset instead so we get a stable match.
    const cells = Array.from(
        container.querySelectorAll<HTMLButtonElement>(`[data-testid="emoji-cell"]`)
    );
    return cells.find((c) => c.dataset.emoji === baseChar) ?? null;
};

beforeEach(() => {
    window.localStorage.clear();
    // The afterEach `vi.restoreAllMocks()` strips the implementation off the
    // global ResizeObserver mock installed in vitest.setup, which Radix's
    // popper (used by the skin-tone DropdownMenu) needs. Re-install it before
    // every test so opening the menu does not throw "observe is not a function".
    global.ResizeObserver = vi.fn().mockImplementation(() => ({
        observe: vi.fn(),
        unobserve: vi.fn(),
        disconnect: vi.fn()
    }));
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe(`EmojiPicker dataset`, () => {
    it(`contains entries across every category`, () => {
        const categories = new Set(EMOJI_DATA.map((e) => e.category));
        expect(categories.size).toBeGreaterThanOrEqual(9);
    });

    it(`searchEmojis filters by name`, () => {
        const results = searchEmojis(`grinning`);
        expect(results.length).toBeGreaterThan(0);
        // Search spans name + keywords (the haystack), so a name-query can also
        // surface emoji that merely carry the term as a tag.
        expect(
            results.every((r) => `${r.name} ${r.keywords.join(` `)}`.includes(`grinning`))
        ).toBe(true);
        // At least one true name hit (e.g. "grinning face") is present.
        expect(results.some((r) => r.name.includes(`grinning`))).toBe(true);
    });

    it(`searchEmojis matches keywords across tokens (AND semantics)`, () => {
        // "happy smile" should narrow to entries whose haystack contains
        // both tokens — not the union.
        const single = searchEmojis(`happy`);
        const both = searchEmojis(`happy smile`);
        expect(both.length).toBeLessThanOrEqual(single.length);
        expect(both.length).toBeGreaterThan(0);
        const haystackHasBoth = both.every((r) => {
            const text = `${r.name} ${r.keywords.join(` `)}`;
            return text.includes(`happy`) && text.includes(`smile`);
        });
        expect(haystackHasBoth).toBe(true);
    });

    it(`searchEmojis returns nothing for an empty query`, () => {
        expect(searchEmojis(``)).toEqual([]);
        expect(searchEmojis(`   `)).toEqual([]);
    });

    it(`searchEmojis is case-insensitive against the precomputed haystack`, () => {
        // PERF-5: the haystack is built + lower-cased once per entry at module
        // load. An upper-case / mixed-case query must still hit the same rows
        // as the lower-case form — proving the cached haystack is lower-cased
        // and the per-keystroke string rebuild is gone.
        const lower = searchEmojis(`grinning`);
        const upper = searchEmojis(`GRINNING`);
        const mixed = searchEmojis(`  GriNNing  `);
        expect(lower.length).toBeGreaterThan(0);
        expect(upper).toEqual(lower);
        expect(mixed).toEqual(lower);
    });

    it(`applySkinTone leaves non-skin emojis unchanged`, () => {
        // The cat is not in the skin-tone set; the function still accepts
        // the call (cells render it uniformly) but the output equals the
        // input.
        expect(applySkinTone(`🐱`, 3)).toBe(`🐱`);
    });

    it(`applySkinTone appends the Fitzpatrick modifier for skin-tone emojis`, () => {
        const out = applySkinTone(`👋`, 4);
        expect(out).toBe(`👋\u{1F3FE}`);
    });

    it(`tone 0 returns the bare base char`, () => {
        expect(applySkinTone(`👋`, 0)).toBe(`👋`);
    });
});

describe(`EmojiPicker`, () => {
    it(`renders the picker shell with search + categories`, () => {
        render(<EmojiPicker onSelect={vi.fn()} />);
        expect(screen.getByTestId(`emoji-picker`)).toBeInTheDocument();
        expect(screen.getByTestId(`emoji-picker-search`)).toBeInTheDocument();
        expect(screen.getByTestId(`emoji-picker-categories`)).toBeInTheDocument();
    });

    it(`hides the search bar when hideSearch is true`, () => {
        render(<EmojiPicker onSelect={vi.fn()} hideSearch />);
        expect(screen.queryByTestId(`emoji-picker-search`)).not.toBeInTheDocument();
    });

    it(`hides the skin-tone toggle when hideSkinTone is true`, () => {
        render(<EmojiPicker onSelect={vi.fn()} hideSkinTone />);
        expect(
            screen.queryByTestId(`emoji-picker-skin-tone-trigger`)
        ).not.toBeInTheDocument();
    });

    it(`fires onSelect with the picked emoji string`, () => {
        const onSelect = vi.fn();
        const { container } = render(<EmojiPicker onSelect={onSelect} />);
        const cell = findCellByEmoji(container, `😀`);
        expect(cell).not.toBeNull();
        fireEvent.click(cell!);
        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onSelect.mock.calls[0]![0]).toBe(`😀`);
        expect(onSelect.mock.calls[0]![1]).toMatchObject({
            char: `😀`,
            category: `smileys`
        });
    });

    it(`applies the active skin tone to skin-toneable emojis`, () => {
        const onSelect = vi.fn();
        const { container } = render(
            <EmojiPicker onSelect={onSelect} skinTone={3} hideSkinTone />
        );
        const wave = findCellByEmoji(container, `👋`);
        expect(wave).not.toBeNull();
        fireEvent.click(wave!);
        expect(onSelect.mock.calls[0]![0]).toBe(`👋\u{1F3FD}`);
    });

    it(`searching narrows the result set to a flat grid`, () => {
        const { container } = render(<EmojiPicker onSelect={vi.fn()} />);
        const search = screen.getByTestId(`emoji-picker-search`) as HTMLInputElement;
        fireEvent.change(search, { target: { value: `grinning` } });
        expect(screen.getByTestId(`emoji-picker-search-results`)).toBeInTheDocument();
        expect(screen.queryByTestId(`emoji-picker-categories`)).not.toBeInTheDocument();
        const cells = container.querySelectorAll(`[data-testid="emoji-cell"]`);
        expect(cells.length).toBeGreaterThan(0);
    });

    it(`shows the no-results state for an unmatched query`, () => {
        render(<EmojiPicker onSelect={vi.fn()} />);
        const search = screen.getByTestId(`emoji-picker-search`) as HTMLInputElement;
        fireEvent.change(search, { target: { value: `__definitelynothere__` } });
        expect(screen.getByTestId(`emoji-picker-no-results`)).toBeInTheDocument();
    });

    it(`Enter inside the search input picks the first result`, () => {
        const onSelect = vi.fn();
        render(<EmojiPicker onSelect={onSelect} />);
        const search = screen.getByTestId(`emoji-picker-search`) as HTMLInputElement;
        fireEvent.change(search, { target: { value: `grinning` } });
        fireEvent.keyDown(search, { key: `Enter` });
        expect(onSelect).toHaveBeenCalledTimes(1);
    });

    it(`Escape clears the query before invoking onClose`, () => {
        const onClose = vi.fn();
        render(<EmojiPicker onSelect={vi.fn()} onClose={onClose} />);
        const search = screen.getByTestId(`emoji-picker-search`) as HTMLInputElement;
        fireEvent.change(search, { target: { value: `grinning` } });
        fireEvent.keyDown(search, { key: `Escape` });
        // First Escape clears the query
        expect(search.value).toBe(``);
        expect(onClose).not.toHaveBeenCalled();
        // Second Escape invokes onClose
        fireEvent.keyDown(search, { key: `Escape` });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it(`persists picked emojis to localStorage under the storagePrefix`, () => {
        const onSelect = vi.fn();
        const { container } = render(
            <EmojiPicker onSelect={onSelect} storagePrefix={`test-prefix`} />
        );
        const cell = findCellByEmoji(container, `🎉`);
        fireEvent.click(cell!);
        const stored = JSON.parse(window.localStorage.getItem(`test-prefix-recent`)!);
        expect(stored).toEqual([`🎉`]);
    });

    it(`does not touch storage when storagePrefix is null`, () => {
        const { container } = render(
            <EmojiPicker onSelect={vi.fn()} storagePrefix={null} />
        );
        const cell = findCellByEmoji(container, `🎉`);
        fireEvent.click(cell!);
        expect(window.localStorage.length).toBe(0);
    });

    it(`dedupes the recents row by base character`, () => {
        const { container } = render(
            <EmojiPicker onSelect={vi.fn()} storagePrefix={`test-prefix`} />
        );
        const cell = findCellByEmoji(container, `🎉`);
        fireEvent.click(cell!);
        fireEvent.click(cell!);
        const stored = JSON.parse(window.localStorage.getItem(`test-prefix-recent`)!);
        // Even after two clicks, the same emoji only appears once in the
        // recents list — pushing the same char to the front dedupes.
        expect(stored).toEqual([`🎉`]);
    });

    it(`survives a corrupt recents blob in storage (non-array)`, () => {
        // TS-3: a stored value that parses but is the wrong shape (here an
        // object instead of a string[]) must not survive the `as T` cast and
        // crash the first `.map` over `recents`. The runtime guard discards it
        // and the picker mounts on an empty recents list.
        window.localStorage.setItem(
            `test-prefix-recent`,
            JSON.stringify({ not: `an array` })
        );
        expect(() =>
            render(<EmojiPicker onSelect={vi.fn()} storagePrefix={`test-prefix`} />)
        ).not.toThrow();
        // No recents section is shown because the corrupt blob was dropped.
        expect(screen.queryByTestId(`emoji-picker-recents`)).not.toBeInTheDocument();
    });

    it(`drops a recents array that contains non-string members`, () => {
        // A partially-valid array (strings mixed with a number) is still the
        // wrong shape for `recents: string[]` — the guard rejects the whole
        // blob rather than letting a non-string reach `.map`.
        window.localStorage.setItem(
            `test-prefix-recent`,
            JSON.stringify([`🎉`, 42, `😀`])
        );
        expect(() =>
            render(<EmojiPicker onSelect={vi.fn()} storagePrefix={`test-prefix`} />)
        ).not.toThrow();
        expect(screen.queryByTestId(`emoji-picker-recents`)).not.toBeInTheDocument();
    });

    it(`renders a recents section once an emoji has been picked`, () => {
        const { container, rerender } = render(
            <EmojiPicker onSelect={vi.fn()} storagePrefix={`test-prefix`} />
        );
        const cell = findCellByEmoji(container, `🎉`);
        fireEvent.click(cell!);
        // Force a re-render so the picker reads from updated state.
        rerender(<EmojiPicker onSelect={vi.fn()} storagePrefix={`test-prefix`} />);
        expect(screen.getByTestId(`emoji-picker-recents`)).toBeInTheDocument();
    });

    it(`uses the controlled skinTone prop when provided`, () => {
        const onSelect = vi.fn();
        const { container, rerender } = render(
            <EmojiPicker onSelect={onSelect} skinTone={1} />
        );
        const wave = findCellByEmoji(container, `👋`);
        fireEvent.click(wave!);
        expect(onSelect.mock.calls[0]![0]).toBe(`👋\u{1F3FB}`);
        // Re-render with a different controlled tone — the next selection
        // picks up the new value without any internal state involvement.
        onSelect.mockClear();
        rerender(<EmojiPicker onSelect={onSelect} skinTone={5} />);
        const wave2 = findCellByEmoji(container, `👋`);
        fireEvent.click(wave2!);
        expect(onSelect.mock.calls[0]![0]).toBe(`👋\u{1F3FF}`);
    });

    it(`exposes a configurable column count via the grid style`, () => {
        const { container } = render(<EmojiPicker onSelect={vi.fn()} columns={6} />);
        const grid = container.querySelector(
            `[data-testid="emoji-picker-grid"]`
        ) as HTMLDivElement;
        expect(grid.style.gridTemplateColumns).toBe(`repeat(6, minmax(0, 1fr))`);
    });

    it(`clicking the clear-search button empties the query`, () => {
        render(<EmojiPicker onSelect={vi.fn()} />);
        const search = screen.getByTestId(`emoji-picker-search`) as HTMLInputElement;
        fireEvent.change(search, { target: { value: `cat` } });
        const clear = screen.getByTestId(`emoji-picker-clear`);
        fireEvent.click(clear);
        expect(search.value).toBe(``);
    });

    it(`keeps a single roving tab stop across the ~1900 grid cells`, () => {
        // A11Y: without roving tabindex a keyboard user would face ~1900
        // sequential tab stops. Exactly one cell must be in the tab order.
        const { container } = render(
            <EmojiPicker onSelect={vi.fn()} hideRecent columns={9} />
        );
        const cells = Array.from(
            container.querySelectorAll<HTMLButtonElement>(
                `[data-testid="emoji-cell"]`
            )
        );
        expect(cells.length).toBeGreaterThan(50);
        expect(cells.filter((c) => c.tabIndex === 0)).toHaveLength(1);
        expect(cells[0]!.tabIndex).toBe(0);
    });

    it(`arrow keys move focus two-dimensionally across the grid`, () => {
        const { container } = render(
            <EmojiPicker onSelect={vi.fn()} hideRecent columns={9} />
        );
        const cells = Array.from(
            container.querySelectorAll<HTMLButtonElement>(
                `[data-testid="emoji-cell"]`
            )
        );
        cells[0]!.focus();
        fireEvent.keyDown(cells[0]!, { key: `ArrowRight` });
        expect(document.activeElement).toBe(cells[1]);
        // ArrowDown advances by one full row (columns=9).
        fireEvent.keyDown(cells[1]!, { key: `ArrowDown` });
        expect(document.activeElement).toBe(cells[10]);
        fireEvent.keyDown(cells[10]!, { key: `Home` });
        expect(document.activeElement).toBe(cells[0]);
        fireEvent.keyDown(cells[0]!, { key: `End` });
        expect(document.activeElement).toBe(cells[cells.length - 1]);
    });

    it(`localizes cell names + search when a German locale is set`, async () => {
        const onSelect = vi.fn();
        const { container } = render(
            <EmojiPicker onSelect={onSelect} locale={`de`} hideRecent />
        );
        // The localized overlay loads asynchronously; once it does the dog cell
        // is labelled with its German name.
        await waitFor(() => {
            const dog = findCellByEmoji(container, `🐶`);
            expect(dog?.getAttribute(`aria-label`)).toBe(`Hundegesicht`);
        });
        // Typing the German term "hund" now surfaces results.
        const search = screen.getByTestId(`emoji-picker-search`) as HTMLInputElement;
        fireEvent.change(search, { target: { value: `hund` } });
        expect(
            screen.getByTestId(`emoji-picker-search-results`)
        ).toBeInTheDocument();
        expect(
            container.querySelectorAll(`[data-testid="emoji-cell"]`).length
        ).toBeGreaterThan(0);
    });
});

describe(`EmojiPicker localization data`, () => {
    it(`loadEmojiLocale("de") localizes names and unions German keywords into search`, async () => {
        const overlay = await loadEmojiLocale(`de`);
        expect(overlay).not.toBeNull();
        expect(overlay!.names.get(`🐶`)).toBe(`Hundegesicht`);
        // English-only search does not match the German name…
        expect(searchEmojis(`hundegesicht`).length).toBe(0);
        // …but with the overlay it surfaces the dog, and English still works.
        const localized = searchEmojis(`hundegesicht`, overlay);
        expect(localized.some((e) => e.char === `🐶`)).toBe(true);
        expect(searchEmojis(`grinning`, overlay).length).toBeGreaterThan(0);
    });

    it(`loadEmojiLocale resolves null for English / unsupported / empty locales`, async () => {
        expect(await loadEmojiLocale(`en`)).toBeNull();
        expect(await loadEmojiLocale(`en-US`)).toBeNull();
        expect(await loadEmojiLocale(undefined)).toBeNull();
        expect(await loadEmojiLocale(``)).toBeNull();
    });
});

describe(`EmojiPicker search ranking`, () => {
    it(`ranks name-prefix matches above mid-word substring hits`, () => {
        // UX: results are ranked (exact name > name prefix > … > substring),
        // so Enter commits the emoji whose name the user meant rather than an
        // arbitrary substring hit.
        const results = searchEmojis(`grin`);
        expect(results.length).toBeGreaterThan(0);
        expect(results[0]!.name.startsWith(`grin`)).toBe(true);
    });

    it(`prefers an exact name match for a short query over incidental substrings`, () => {
        // "cat" appears mid-word in e.g. "certificate"; the exact-name 🐈 "cat"
        // must rank first.
        const results = searchEmojis(`cat`);
        expect(results.length).toBeGreaterThan(0);
        expect(results[0]!.name).toBe(`cat`);
    });
});

describe(`EmojiPicker review fixes`, () => {
    it(`renders the clear-search control as a padded button, not a bare glyph`, () => {
        render(<EmojiPicker onSelect={vi.fn()} />);
        const search = screen.getByTestId(`emoji-picker-search`) as HTMLInputElement;
        fireEvent.change(search, { target: { value: `cat` } });
        const clear = screen.getByTestId(`emoji-picker-clear`);
        // icon-sm Button => 32px square hit area (>= WCAG 2.5.8 24px minimum),
        // replacing the previous 14px unpadded X glyph.
        expect(clear.className).toContain(`size-8`);
    });

    it(`positions the search affordances with RTL-safe logical utilities`, () => {
        render(<EmojiPicker onSelect={vi.fn()} />);
        const input = screen.getByTestId(`emoji-picker-search`);
        // Logical padding so the row mirrors under dir="rtl".
        expect(input.className).toContain(`ps-7`);
        expect(input.className).toContain(`pe-8`);
        const searchRow = input.parentElement!;
        // No physical left/right utilities remain on the search row.
        expect(searchRow.innerHTML).not.toMatch(/\bleft-4\b/);
        expect(searchRow.innerHTML).not.toMatch(/\bright-4\b/);
        const icon = searchRow.querySelector(`svg`)!;
        expect(icon.getAttribute(`class`)).toContain(`start-4`);
    });

    it(`models category buttons as aria-pressed toggles, not an unfinished tablist`, () => {
        const { container } = render(<EmojiPicker onSelect={vi.fn()} />);
        // The tabs pattern is not fully implemented (no tabpanel / roving
        // tabindex), so the semantics are honest toggle buttons.
        expect(container.querySelector(`[role="tablist"]`)).toBeNull();
        expect(container.querySelector(`[role="tab"]`)).toBeNull();
        const tabs = Array.from(
            container.querySelectorAll(`[data-testid="emoji-picker-category"]`)
        );
        expect(tabs).toHaveLength(9);
        const pressed = tabs.filter((t) => t.getAttribute(`aria-pressed`) === `true`);
        expect(pressed).toHaveLength(1);
        expect(pressed[0]!.getAttribute(`data-category`)).toBe(`smileys`);
    });

    it(`Escape from a focused grid cell invokes onClose (not only from search)`, () => {
        // API: onClose documents "Escape anywhere inside the picker". The
        // handler lives on the root, so a focused grid cell honours it.
        const onClose = vi.fn();
        const { container } = render(
            <EmojiPicker onSelect={vi.fn()} onClose={onClose} hideRecent />
        );
        const cell = container.querySelector<HTMLButtonElement>(
            `[data-testid="emoji-cell"]`
        )!;
        cell.focus();
        fireEvent.keyDown(cell, { key: `Escape` });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it(`exposes the skin-tone menu as radio items with a checked state + text label`, async () => {
        const userEvent = (await import(`@testing-library/user-event`)).default;
        const user = userEvent.setup();
        render(<EmojiPicker onSelect={vi.fn()} skinTone={0} />);
        await user.click(screen.getByTestId(`emoji-picker-skin-tone-trigger`));
        const options = screen.getAllByTestId(`emoji-picker-skin-tone-option`);
        expect(options).toHaveLength(6);
        // A11Y: role menuitemradio + aria-checked convey selection, not colour
        // alone; each tone is also named in text.
        expect(options.every((o) => o.getAttribute(`role`) === `menuitemradio`)).toBe(true);
        const checked = options.filter((o) => o.getAttribute(`aria-checked`) === `true`);
        expect(checked).toHaveLength(1);
        expect(checked[0]!.getAttribute(`data-tone`)).toBe(`0`);
        expect(checked[0]!).toHaveTextContent(`Default`);
    });

    it(`selecting a tone from the radio menu updates the applied skin tone`, async () => {
        const userEvent = (await import(`@testing-library/user-event`)).default;
        const user = userEvent.setup();
        const onSkinToneChange = vi.fn();
        render(
            <EmojiPicker
                onSelect={vi.fn()}
                onSkinToneChange={onSkinToneChange}
                storagePrefix={null}
            />
        );
        await user.click(screen.getByTestId(`emoji-picker-skin-tone-trigger`));
        const options = screen.getAllByTestId(`emoji-picker-skin-tone-option`);
        const dark = options.find((o) => o.getAttribute(`data-tone`) === `5`)!;
        await user.click(dark);
        expect(onSkinToneChange).toHaveBeenCalledWith(5);
    });

    it(`uses an instant scroll when the user prefers reduced motion`, () => {
        // RULES: prefers-reduced-motion downgrades the category smooth-scroll
        // to an instant jump.
        vi.stubGlobal(`matchMedia`, (query: string) => ({
            matches: query.includes(`reduce`),
            media: query,
            onchange: null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
            dispatchEvent: vi.fn()
        }));
        render(<EmojiPicker onSelect={vi.fn()} hideRecent />);
        const scroll = screen.getByTestId(`emoji-picker-scroll`);
        const scrollTo = vi.fn();
        scroll.scrollTo = scrollTo as unknown as typeof scroll.scrollTo;
        const foodTab = screen
            .getAllByTestId(`emoji-picker-category`)
            .find((t) => t.getAttribute(`data-category`) === `food`)!;
        fireEvent.click(foodTab);
        expect(scrollTo).toHaveBeenCalledTimes(1);
        expect(scrollTo.mock.calls[0]![0]).toMatchObject({ behavior: `auto` });
        vi.unstubAllGlobals();
    });

    it(`scroll-spy never selects the recents pseudo-section as the active category`, () => {
        // REACT: the recents section carries data-category-section="recent",
        // which is not an EmojiCategoryId. The scroll-spy must exclude it so
        // the tab strip is never deselected near the top.
        window.localStorage.setItem(`spy-recent`, JSON.stringify([`🎉`]));
        vi.stubGlobal(`requestAnimationFrame`, (cb: FrameRequestCallback) => {
            cb(0);
            return 0;
        });
        vi.stubGlobal(`cancelAnimationFrame`, vi.fn());
        const { container } = render(
            <EmojiPicker onSelect={vi.fn()} storagePrefix={`spy`} />
        );
        // Recents section renders because a recent emoji is stored.
        expect(screen.getByTestId(`emoji-picker-recents`)).toBeInTheDocument();
        const scroll = screen.getByTestId(`emoji-picker-scroll`);
        vi.spyOn(scroll, `getBoundingClientRect`).mockReturnValue({ top: 0 } as DOMRect);
        for (const s of Array.from(
            scroll.querySelectorAll<HTMLElement>(`[data-category-section]`)
        )) {
            const cat = s.dataset.categorySection;
            vi.spyOn(s, `getBoundingClientRect`).mockReturnValue({
                // recents pinned at the top, categories just below the fold.
                top: cat === `recent` ? 0 : 100
            } as DOMRect);
        }
        fireEvent.scroll(scroll);
        const tabs = Array.from(
            container.querySelectorAll(`[data-testid="emoji-picker-category"]`)
        );
        const pressed = tabs.filter((t) => t.getAttribute(`aria-pressed`) === `true`);
        // Exactly one real category stays active — not zero (which is what the
        // "recent" hijack produced).
        expect(pressed).toHaveLength(1);
        expect(pressed[0]!.getAttribute(`data-category`)).toBe(`smileys`);
        vi.unstubAllGlobals();
    });
});
