/**
 * Emoji dataset shipped with `<EmojiPicker>`.
 *
 * The raw list lives in `emojiData.generated.ts`, which is produced from the
 * authoritative Unicode CLDR dataset (`emojibase-data`) by
 * `generateEmojiData.mjs` as part of `build:lib`. It is the COMPLETE base set
 * (every category fully populated — e.g. all ~270 flags, not a hand-picked
 * subset). Skin-tone variants are not listed individually; they are applied at
 * runtime (see {@link applySkinTone}), keeping the list to one row per emoji.
 *
 * To add newly released Unicode emoji, bump the `emojibase-data` dependency and
 * rebuild — the generator re-emits the data and `emojiData.test.ts` asserts the
 * committed file still matches the source (no missing emoji).
 *
 * Each runtime entry exposes `char`, `name`, lower-cased `keywords` (for O(n)
 * search), `category` and `hasSkinTone`.
 */

import { GENERATED_EMOJIS } from "./emojiData.generated";

export type EmojiCategoryId =
    | `smileys`
    | `people`
    | `animals`
    | `food`
    | `activities`
    | `travel`
    | `objects`
    | `symbols`
    | `flags`;

export interface EmojiCategoryDefinition {
    readonly id: EmojiCategoryId;
    /**
     * The emoji glyph rendered as this category's tab icon (and, for the hand
     * category, the skin-tone trigger).
     *
     * Deliberate exemption from the "lucide icons only, no emoji as icons"
     * rule: the tab icon is a *live preview* of the category's own content —
     * a representative emoji rendered by the exact same font stack the grid
     * uses. A lucide line-icon (Smile, Dog, Pizza, …) would be a stylised
     * substitute, not a preview, and would not reflect the user's platform
     * emoji rendering. The glyph is purely presentational (each tab also
     * carries a translated `aria-label` / `title`), so it conveys no
     * information by itself.
     */
    readonly iconEmoji: string;
}

export const EMOJI_CATEGORIES: ReadonlyArray<EmojiCategoryDefinition> = [
    { id: `smileys`, iconEmoji: `😀` },
    { id: `people`, iconEmoji: `👋` },
    { id: `animals`, iconEmoji: `🐶` },
    { id: `food`, iconEmoji: `🍕` },
    { id: `activities`, iconEmoji: `⚽` },
    { id: `travel`, iconEmoji: `🚗` },
    { id: `objects`, iconEmoji: `💡` },
    { id: `symbols`, iconEmoji: `❤️` },
    { id: `flags`, iconEmoji: `🏳️` }
];

export interface EmojiEntry {
    readonly char: string;
    readonly name: string;
    readonly keywords: ReadonlyArray<string>;
    readonly category: EmojiCategoryId;
    readonly hasSkinTone: boolean;
}

/**
 * Fitzpatrick skin-tone modifier code points. Index 0 is "default" (no
 * modifier), 1–5 are the Unicode FITZPATRICK TYPE-1 through TYPE-6
 * modifiers (1-2 is a single modifier covering both lightest tones).
 */
export const SKIN_TONE_MODIFIERS: ReadonlyArray<string> = [
    ``,
    `\u{1F3FB}`,
    `\u{1F3FC}`,
    `\u{1F3FD}`,
    `\u{1F3FE}`,
    `\u{1F3FF}`
];

export type SkinToneIndex = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * Apply a Fitzpatrick skin tone to an emoji that supports it. Falls back
 * to the bare character when the index is 0 or the emoji is not in the
 * skin-tone set. The membership check is sourced from the dataset (see
 * SKIN_TONE_CAPABLE_CHARS below) so callers can apply this function
 * uniformly across a row of mixed entries without leaking spurious
 * modifiers onto cats / hearts / etc.
 */
export const applySkinTone = (char: string, toneIndex: SkinToneIndex): string => {
    if (toneIndex === 0) return char;
    if (!SKIN_TONE_CAPABLE_CHARS.has(char)) return char;
    const modifier = SKIN_TONE_MODIFIERS[toneIndex];
    if (modifier === undefined || modifier === ``) return char;
    return char + modifier;
};

export const EMOJI_DATA: ReadonlyArray<EmojiEntry> = GENERATED_EMOJIS.map(
    ([char, name, keywords, category, hasSkinTone]) => ({
        char,
        name,
        keywords: keywords.length > 0 ? keywords.split(/\s+/) : [],
        category,
        hasSkinTone: hasSkinTone === 1
    })
);

// Index by category for O(1) tab-switch lookup. Filtering on every render
// adds up at ~1900 entries; the picker reads from this map instead.
const indexByCategory = new Map<EmojiCategoryId, EmojiEntry[]>();
for (const entry of EMOJI_DATA) {
    const bucket = indexByCategory.get(entry.category);
    if (bucket) bucket.push(entry);
    else indexByCategory.set(entry.category, [entry]);
}

// Set membership lookup for `applySkinTone` — see the function comment.
const SKIN_TONE_CAPABLE_CHARS = new Set<string>(
    EMOJI_DATA.filter((entry) => entry.hasSkinTone).map((entry) => entry.char)
);

export const emojisInCategory = (id: EmojiCategoryId): ReadonlyArray<EmojiEntry> => {
    return indexByCategory.get(id) ?? [];
};

// Precompute the lower-cased "name + keywords" haystack once per entry at
// module load. The previous implementation rebuilt this string for every one
// of the ~1900 entries on every keystroke; the haystack never changes, so we
// pay the concatenation + lower-casing a single time and the per-search work
// drops to a substring scan over the cached strings. The query is lower-cased
// before matching, so the haystack is too (entry names are already lower-case
// in the CLDR source, so this never narrows the result set).
const SEARCH_INDEX: ReadonlyArray<{
    entry: EmojiEntry;
    name: string;
    haystack: string;
}> = EMOJI_DATA.map((entry) => ({
    entry,
    name: entry.name.toLowerCase(),
    haystack: `${entry.name} ${entry.keywords.join(` `)}`.toLowerCase()
}));

/**
 * Relevance score for a matched entry. Higher is better. The tiers make a
 * short query surface the emoji whose *name* the user most likely meant before
 * incidental keyword substring hits — e.g. typing "cat" ranks the 🐱 "cat"
 * ahead of every entry that merely carries "cat" inside "certificate". Ties
 * are broken by dataset order at the call site, so the result is stable.
 */
const rankMatch = (
    query: string,
    tokens: ReadonlyArray<string>,
    names: ReadonlyArray<string>,
    haystack: string
): number => {
    // Exact name equality is the strongest signal.
    if (names.some((n) => n === query)) return 100;
    // The whole name begins with the full (multi-word) query.
    if (names.some((n) => n.startsWith(query))) return 90;
    // Every token is the prefix of some word in the name.
    const nameWords = names.flatMap((n) => n.split(/\s+/));
    if (tokens.every((tok) => nameWords.some((w) => w.startsWith(tok)))) return 80;
    const hayWords = haystack.split(/\s+/);
    // Every token matches a whole keyword/word in the haystack.
    if (tokens.every((tok) => hayWords.some((w) => w === tok))) return 60;
    // Every token is the prefix of some haystack word.
    if (tokens.every((tok) => hayWords.some((w) => w.startsWith(tok)))) return 40;
    // Fell through to a mid-word substring match only.
    return 20;
};

/**
 * A localized name/keyword overlay for a single language (see
 * {@link loadEmojiLocale}). `names` maps a base emoji char to its localized
 * display name (used for the cell `title` / `aria-label`); `haystacks` maps a
 * char to a lower-cased "name keywords" string that is *unioned* into the
 * English search corpus so a user can type in either the active language or
 * English and still find the emoji.
 */
export interface EmojiLocaleOverlay {
    readonly names: ReadonlyMap<string, string>;
    readonly haystacks: ReadonlyMap<string, string>;
}

/**
 * Lazily load the localized name/keyword table for a BCP-47 locale (only the
 * primary subtag matters, so `de`, `de-DE`, `de-AT` all resolve to German).
 * The German dataset is a code-split chunk that is only fetched when a German
 * locale is actually requested — English callers pay nothing. Unsupported
 * locales resolve to `null` (English-only behaviour).
 */
export const loadEmojiLocale = async (
    locale: string | undefined | null
): Promise<EmojiLocaleOverlay | null> => {
    if (!locale) return null;
    const primary = locale.toLowerCase().split(/[-_]/)[0];
    if (primary !== `de`) return null;
    const mod = await import(`./emojiData.de.generated`);
    const names = new Map<string, string>();
    const haystacks = new Map<string, string>();
    for (const [char, name, keywords] of mod.GENERATED_EMOJIS_DE) {
        names.set(char, name);
        haystacks.set(char, `${name} ${keywords}`.toLowerCase());
    }
    return { names, haystacks };
};

/**
 * Case-insensitive, AND-matched substring search across name + keywords, with
 * relevance ranking. The query is split on whitespace and *every* token must
 * appear somewhere in the entry's haystack (so "smile cat" narrows rather than
 * unions). Matches are then ordered by {@link rankMatch}: exact name > name
 * prefix > name-word prefix > whole-word keyword > keyword prefix > mid-word
 * substring, with ties broken by dataset order. Without the ranking, Enter in
 * the search box would commit an arbitrary substring hit for short queries
 * (e.g. "cat" surfacing "certificate" first); ranking puts the name match the
 * user meant at the top.
 *
 * When a localized `overlay` is supplied, each entry's haystack is unioned
 * with the localized name + keywords, so a German user typing "Hund" or "Herz"
 * matches — without losing the ability to search by the English term. The
 * localized name also participates in name-tier ranking.
 */
export const searchEmojis = (
    query: string,
    overlay?: EmojiLocaleOverlay | null
): ReadonlyArray<EmojiEntry> => {
    const normalized = query.trim().toLowerCase();
    if (normalized.length === 0) return [];
    const tokens = normalized.split(/\s+/);
    const matches: { entry: EmojiEntry; score: number; order: number }[] = [];
    let order = 0;
    for (const { entry, name, haystack } of SEARCH_INDEX) {
        const index = order++;
        const extra = overlay?.haystacks.get(entry.char);
        const hay = extra ? `${haystack} ${extra}` : haystack;
        if (!tokens.every((tok) => hay.includes(tok))) continue;
        const localizedName = overlay?.names.get(entry.char)?.toLowerCase();
        const names = localizedName ? [name, localizedName] : [name];
        matches.push({
            entry,
            score: rankMatch(normalized, tokens, names, hay),
            order: index
        });
    }
    matches.sort((a, b) => b.score - a.score || a.order - b.order);
    return matches.map((m) => m.entry);
};
