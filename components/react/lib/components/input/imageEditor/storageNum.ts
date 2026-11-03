import { readStorageItem } from "@/lib/webStorage";

/**
 * Read a numeric setting from `localStorage`, clamped to `[min, max]` with a
 * fallback (#168).
 *
 * A MISSING key must fall back — not silently become `0`. `Number(null)` and
 * `Number("")` both evaluate to `0`, which passes a `>= 0` range check, so the
 * naive `Number(localStorage.getItem(key))` returned `0` for every unset setting
 * whose `min` is `0` (brush/spot feather). That baked a hard-edged brush into
 * every fresh profile and then persisted the wrong `0` back. We therefore inspect
 * the RAW string first and only coerce when it actually holds a value.
 */
export const readNum = (key: string, fallback: number, min: number, max: number): number => {
    // Blocked / unavailable storage reads as null -> fallback.
    const raw = readStorageItem(`localStorage`, key);
    if (raw == null || raw === ``) return fallback;
    const v = Number(raw);
    return Number.isFinite(v) && v >= min && v <= max ? v : fallback;
};
