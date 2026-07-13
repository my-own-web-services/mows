import { describe, it, expect, beforeEach } from "vitest";
import { readNum } from "./storageNum";

describe(`readNum`, () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it(`returns the fallback when the key is absent — never 0 (#168 first-use)`, () => {
        // Regression: Number(localStorage.getItem(missing)) === Number(null) === 0,
        // which passes a `>= 0` range check and silently produced a 0 feather.
        expect(readNum(`brush_feather`, 0.4, 0, 1)).toBe(0.4);
        expect(readNum(`spot_feather`, 0.5, 0, 1)).toBe(0.5);
    });

    it(`returns the fallback when the stored value is an empty string`, () => {
        localStorage.setItem(`k`, ``);
        expect(readNum(`k`, 0.4, 0, 1)).toBe(0.4);
    });

    it(`returns the stored value when present and in range`, () => {
        localStorage.setItem(`k`, `0.25`);
        expect(readNum(`k`, 0.4, 0, 1)).toBe(0.25);
    });

    it(`honours an explicitly stored 0 when 0 is in range`, () => {
        localStorage.setItem(`k`, `0`);
        expect(readNum(`k`, 0.4, 0, 1)).toBe(0);
    });

    it(`falls back when the stored value is out of range`, () => {
        localStorage.setItem(`k`, `5`);
        expect(readNum(`k`, 0.4, 0, 1)).toBe(0.4);
    });

    it(`falls back when the stored value is not a finite number`, () => {
        localStorage.setItem(`k`, `abc`);
        expect(readNum(`k`, 0.4, 0, 1)).toBe(0.4);
    });
});
