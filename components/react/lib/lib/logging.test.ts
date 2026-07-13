import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger, log } from "./logging";

describe(`Logger`, () => {
    let groupSpy: ReturnType<typeof vi.spyOn>;
    let savedDefaultLevel: typeof Logger.defaultLevel;
    let savedFileFilter: typeof Logger.fileFilter;

    beforeEach(() => {
        savedDefaultLevel = Logger.defaultLevel;
        savedFileFilter = Logger.fileFilter;
        groupSpy = vi.spyOn(console, `groupCollapsed`).mockImplementation(() => {});
        vi.spyOn(console, `groupEnd`).mockImplementation(() => {});
        vi.spyOn(console, `log`).mockImplementation(() => {});
    });

    afterEach(() => {
        Logger.defaultLevel = savedDefaultLevel;
        Logger.fileFilter = savedFileFilter;
        vi.restoreAllMocks();
    });

    it(`ships no file-specific filters by default (no HotkeyManager DEBUG noise)`, () => {
        // The default filter used to carry `HotkeyManager: DEBUG`, leaking a
        // groupCollapsed line for every hotkey press in production.
        expect(Logger.fileFilter).toEqual({});
    });

    it(`does not emit DEBUG output when defaultLevel is ERROR`, () => {
        Logger.defaultLevel = `ERROR`;
        Logger.fileFilter = {};
        log.debug(`should be filtered`);
        expect(groupSpy).not.toHaveBeenCalled();
    });

    it(`always emits ERROR output at the default ERROR level`, () => {
        Logger.defaultLevel = `ERROR`;
        Logger.fileFilter = {};
        log.error(`boom`);
        expect(groupSpy).toHaveBeenCalledTimes(1);
    });

    it(`still logs an ERROR when the caller stack cannot be parsed`, () => {
        Logger.defaultLevel = `ERROR`;
        Logger.fileFilter = {};
        // Simulate a non-Chrome / minified stack shape that the caller-info
        // regex cannot parse: force Error().stack to a value without a
        // "file:line:col" frame. The message must still be logged (with a
        // <unknown> caller) rather than silently dropped.
        const originalStack = Object.getOwnPropertyDescriptor(Error.prototype, `stack`);
        const errorSpy = vi
            .spyOn(globalThis, `Error`)
            .mockImplementation(() => ({ stack: `no-frames-here` }) as Error);
        try {
            log.error(`must survive`);
        } finally {
            errorSpy.mockRestore();
            if (originalStack) {
                Object.defineProperty(Error.prototype, `stack`, originalStack);
            }
        }
        expect(groupSpy).toHaveBeenCalledTimes(1);
        expect(String(groupSpy.mock.calls[0][0])).toContain(`<unknown>`);
    });
});
