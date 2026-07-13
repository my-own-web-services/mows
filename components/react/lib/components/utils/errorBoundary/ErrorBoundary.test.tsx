import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Translation } from "../../../lib/languages";
import baseEn from "../../../lib/languages/en-US/default";
import { ActionManager } from "../../../lib/mowsContext/ActionManager";
import { HotkeyManager } from "../../../lib/mowsContext/HotkeyManager";
import {
    defaultCodeEditorSettings,
    defaultToastSettings,
    MowsContext,
    type MowsContextType
} from "../../../lib/mowsContext/MowsContext";
import ErrorBoundary from "./ErrorBoundary";

const toastError = vi.fn();
vi.mock(`sonner`, () => ({
    toast: {
        error: (...args: unknown[]) => toastError(...args)
    }
}));

/** Build a minimal MowsContextType suitable for wrapping ErrorBoundary. */
const buildContext = (overrides?: Partial<MowsContextType>): MowsContextType => {
    const am = new ActionManager({ recentActionsStorageKey: `eb-test`, maxRecentActions: 5 });
    const hm = new HotkeyManager(am, { configStorageKey: `eb-test-hk`, defaultHotkeys: {} });
    return {
        auth: {} as never,
        authConfigured: false,
        mowsUser: null,
        storagePrefix: `test`,
        setTheme: async () => undefined,
        currentTheme: { id: `light`, name: `Light` },
        setLanguage: () => undefined,
        t: baseEn,
        currentLanguage: undefined,
        themes: [{ id: `light`, name: `Light` }],
        languages: [],
        actionManager: am,
        hotkeyManager: hm,
        currentlyOpenModal: undefined,
        changeActiveModal: vi.fn(),
        codeThemes: [],
        currentCodeTheme: undefined,
        setCodeTheme: () => undefined,
        codeEditorSettings: defaultCodeEditorSettings,
        setCodeEditorSettings: () => undefined,
        toastSettings: defaultToastSettings,
        setToastSettings: () => undefined,
        ...overrides
    } as unknown as MowsContextType;
};

// A child that throws on its first render. Throwing during render is what a
// real ErrorBoundary is meant to catch.
const Boom = ({ message }: { message?: string }): null => {
    throw new Error(message ?? `kaboom`);
};

describe(`ErrorBoundary`, () => {
    let consoleError: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        toastError.mockClear();
        // React logs caught errors to the console; silence it so the test
        // output stays readable.
        consoleError = vi.spyOn(console, `error`).mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it(`renders children when nothing throws`, () => {
        render(
            <ErrorBoundary>
                <span>all good</span>
            </ErrorBoundary>
        );
        expect(screen.getByText(`all good`)).toBeInTheDocument();
    });

    it(`renders the default fallback and fires a toast when a child throws`, () => {
        render(
            <ErrorBoundary>
                <Boom message={`boom message`} />
            </ErrorBoundary>
        );

        expect(screen.getByRole(`alert`)).toBeInTheDocument();
        expect(screen.getByText(`Something went wrong`)).toBeInTheDocument();
        expect(screen.getByText(`boom message`)).toBeInTheDocument();
        expect(toastError).toHaveBeenCalledWith(`boom message`);
    });

    it(`renders a custom fallback when provided`, () => {
        render(
            <ErrorBoundary fallback={<span>custom fallback</span>}>
                <Boom />
            </ErrorBoundary>
        );
        expect(screen.getByText(`custom fallback`)).toBeInTheDocument();
        expect(screen.queryByText(`Something went wrong`)).not.toBeInTheDocument();
    });

    it(`calls onError with the error and component stack`, () => {
        const onError = vi.fn();
        render(
            <ErrorBoundary onError={onError}>
                <Boom message={`reported`} />
            </ErrorBoundary>
        );
        expect(onError).toHaveBeenCalledTimes(1);
        const [error, info] = onError.mock.calls[0];
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe(`reported`);
        expect(info).toHaveProperty(`componentStack`);
    });

    it(`recovers via "Try again" once the child stops throwing`, async () => {
        const user = userEvent.setup();

        // `shouldThrow` is module-mutable so the child can stop throwing
        // between the initial render and the boundary reset.
        let shouldThrow = true;
        const MaybeBoom = (): ReactElement => {
            if (shouldThrow) {
                throw new Error(`first render`);
            }
            return <span>recovered</span>;
        };

        render(
            <ErrorBoundary>
                <MaybeBoom />
            </ErrorBoundary>
        );

        // The boundary is showing its fallback.
        expect(screen.getByText(`Something went wrong`)).toBeInTheDocument();

        // The underlying cause is gone; resetting the boundary re-renders the
        // children, which now succeed.
        shouldThrow = false;
        await user.click(screen.getByRole(`button`, { name: `Try again` }));
        expect(screen.getByText(`recovered`)).toBeInTheDocument();
        expect(screen.queryByText(`Something went wrong`)).not.toBeInTheDocument();
    });

    it(`uses translated strings from MowsContext when a provider is present`, () => {
        const customCtx = buildContext({
            t: {
                ...baseEn,
                errorBoundary: {
                    title: `Etwas ist schiefgelaufen`,
                    tryAgain: `Erneut versuchen`,
                    somethingWentWrong: `Etwas ist schiefgelaufen`
                }
            } as Translation
        });

        render(
            <MowsContext.Provider value={customCtx}>
                <ErrorBoundary>
                    <Boom message={`Fehler`} />
                </ErrorBoundary>
            </MowsContext.Provider>
        );

        expect(screen.getByText(`Etwas ist schiefgelaufen`)).toBeInTheDocument();
        expect(screen.getByRole(`button`, { name: `Erneut versuchen` })).toBeInTheDocument();
    });

    it(`falls back to English strings when no MowsContext provider is present`, () => {
        render(
            <ErrorBoundary>
                <Boom />
            </ErrorBoundary>
        );

        expect(screen.getByText(`Something went wrong`)).toBeInTheDocument();
        expect(screen.getByRole(`button`, { name: `Try again` })).toBeInTheDocument();
    });

    it(`uses translation fallback text in toast when error has no message`, () => {
        const customCtx = buildContext({
            t: {
                ...baseEn,
                errorBoundary: {
                    title: `Etwas ist schiefgelaufen`,
                    tryAgain: `Erneut versuchen`,
                    somethingWentWrong: `Etwas ist schiefgelaufen`
                }
            } as Translation
        });

        render(
            <MowsContext.Provider value={customCtx}>
                <ErrorBoundary>
                    {/* Throw an error with no message so the fallback toast string is used */}
                    <Boom message={``} />
                </ErrorBoundary>
            </MowsContext.Provider>
        );

        // The toast should use the translated fallback, not the hardcoded English
        expect(toastError).toHaveBeenCalledWith(`Etwas ist schiefgelaufen`);
    });
});
