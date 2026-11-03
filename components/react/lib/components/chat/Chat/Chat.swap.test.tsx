import "@testing-library/jest-dom/vitest";
import { createElement, forwardRef, useCallback, type ComponentType } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// AutoSizer reports zero in jsdom; feed a fixed viewport (mirrors Chat.test).
vi.mock(`react-virtualized-auto-sizer`, () => ({
    default: ({
        children
    }: {
        children: (size: { width: number; height: number }) => React.ReactNode;
    }) => children({ width: 800, height: 600 })
}));

// Wrap VariableSizeList so a test can observe `resetAfterIndex` on the actual
// instance. react-window installs that method as an OWN property of the
// instance (in `initInstanceProps`), not on the prototype, so it can only be
// intercepted through the instance ref — which this proxy forwards.
const resetCalls: number[] = [];
vi.mock(`react-window`, async (importOriginal) => {
    const actual = (await importOriginal()) as {
        VariableSizeList: ComponentType<Record<string, unknown>>;
    };
    const Real = actual.VariableSizeList;
    const SpyList = forwardRef<unknown, Record<string, unknown>>((props, ref) => {
        const capture = useCallback(
            (inst: unknown) => {
                const list = inst as {
                    __spied?: boolean;
                    resetAfterIndex?: (index: number, force?: boolean) => void;
                } | null;
                if (list && !list.__spied && typeof list.resetAfterIndex === `function`) {
                    list.__spied = true;
                    const real = list.resetAfterIndex.bind(list);
                    list.resetAfterIndex = (index: number, force?: boolean) => {
                        resetCalls.push(index);
                        return real(index, force);
                    };
                }
                if (typeof ref === `function`) ref(inst);
                else if (ref) (ref as { current: unknown }).current = inst;
            },
            [ref]
        );
        return createElement(Real, { ...props, ref: capture });
    });
    (SpyList as { displayName?: string }).displayName = `SpyListSpy`;
    return { ...actual, VariableSizeList: SpyList };
});

import Chat from "./Chat";
import type { ChatMessage, ChatUser } from "./types";

const USERS: Record<string, ChatUser> = {
    alice: { id: `alice`, name: `Alice` }
};

const baseTime = new Date(`2025-06-10T10:00:00Z`).getTime();

const makeMessage = (overrides: Partial<ChatMessage>): ChatMessage => ({
    id: `m-${Math.random().toString(36).slice(2)}`,
    authorId: `alice`,
    body: `hello`,
    createdAt: baseTime,
    ...overrides
});

const conversation = (prefix: string, count: number): ChatMessage[] =>
    Array.from({ length: count }, (_, i) =>
        makeMessage({ id: `${prefix}${i}`, body: `${prefix}${i}`, createdAt: baseTime + i * 1000 })
    );

// The react-window outer (scrollable) node carries inline `overflow` styling.
const getScrollOuter = (container: HTMLElement): HTMLElement => {
    const outer = container.querySelector<HTMLElement>(`div[style*="overflow"]`);
    if (!outer) throw new Error(`scroll outer not found`);
    return outer;
};
const stubScrollMetrics = (outer: HTMLElement, scrollHeight: number, clientHeight: number) => {
    Object.defineProperty(outer, `scrollHeight`, { value: scrollHeight, configurable: true });
    Object.defineProperty(outer, `clientHeight`, { value: clientHeight, configurable: true });
};

// BUGFIX: switching conversations on the operator side swaps the `messages`
// array wholesale while the same VariableSizeList instance stays mounted.
// react-window keeps its offset/size cache (`itemMetadataMap`,
// `lastMeasuredIndex`) keyed by INDEX on a per-instance basis, so conversation
// B's rows (same indices, different ids/heights) were laid out against
// conversation A's cached offsets — absolutely-positioned rows overlapping until
// each late remeasure trickled in. Chat now detects a wholesale swap (no shared
// message id) and resets the virtualizer + viewport as if freshly mounted.
describe(`Chat — conversation swap`, () => {
    beforeEach(() => {
        resetCalls.length = 0;
    });
    afterEach(() => {
        resetCalls.length = 0;
    });

    it(`resets the virtualizer offset cache when the whole message set is swapped`, () => {
        const convA = conversation(`a`, 5);
        const convB = conversation(`b`, 5);
        const { rerender } = render(
            <Chat
                messages={convA}
                users={USERS}
                currentUserId={`x`}
                layout={`bubbles`}
                showDateDividers={false}
            />
        );

        // An append shares ids with the previous set — history paging / streaming
        // must NOT trigger a full offset-cache reset (that would fight the
        // prepend anchor and re-pin the viewport on every tail growth).
        resetCalls.length = 0;
        rerender(
            <Chat
                messages={[...convA, makeMessage({ id: `a9`, body: `late`, createdAt: baseTime + 9000 })]}
                users={USERS}
                currentUserId={`x`}
                layout={`bubbles`}
                showDateDividers={false}
            />
        );
        expect(resetCalls).not.toContain(0);

        // A wholesale swap (no shared id) MUST reset the whole offset cache
        // (`resetAfterIndex(0)`) so react-window recomputes every offset from the
        // new set — otherwise B's rows inherit A's stale offsets and overlap.
        resetCalls.length = 0;
        rerender(
            <Chat
                messages={convB}
                users={USERS}
                currentUserId={`x`}
                layout={`bubbles`}
                showDateDividers={false}
            />
        );
        expect(resetCalls).toContain(0);
    });

    it(`starts a swapped conversation at the bottom, clearing the stale scrolled-up state`, () => {
        const convA = conversation(`a`, 5);
        const convB = conversation(`b`, 5);
        const { container, rerender } = render(
            <Chat
                messages={convA}
                users={USERS}
                currentUserId={`x`}
                layout={`bubbles`}
                showDateDividers={false}
            />
        );
        const outer = getScrollOuter(container);
        // Scroll up inside conversation A so the chat is no longer pinned to the
        // bottom (`stickyBottom` = false). scrollTop must differ from the initial
        // 0 or react-window skips onScroll.
        stubScrollMetrics(outer, 2000, 600);
        outer.scrollTop = 100;
        fireEvent.scroll(outer);

        // A new tail message arriving in A while scrolled up raises the
        // jump-to-latest pill (the user missed it).
        rerender(
            <Chat
                messages={[...convA, makeMessage({ id: `a9`, body: `late`, createdAt: baseTime + 9000 })]}
                users={USERS}
                currentUserId={`x`}
                layout={`bubbles`}
                showDateDividers={false}
            />
        );
        expect(screen.queryByTestId(`chat-jump-to-latest`)).not.toBeNull();

        // Swapping to conversation B must behave like a fresh mount: re-pin to the
        // bottom and drop the missed-message counter, so the pill disappears.
        rerender(
            <Chat
                messages={convB}
                users={USERS}
                currentUserId={`x`}
                layout={`bubbles`}
                showDateDividers={false}
            />
        );
        expect(screen.queryByTestId(`chat-jump-to-latest`)).toBeNull();

        // The new conversation's rows are rendered (and only those).
        expect(container.querySelector(`[data-message-id="b0"]`)).not.toBeNull();
        expect(container.querySelector(`[data-message-id="a0"]`)).toBeNull();
    });
});
