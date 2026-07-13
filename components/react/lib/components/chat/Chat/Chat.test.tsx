import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// react-virtualized-auto-sizer reads its parent dimensions via the layout
// pipeline; jsdom reports zero, so we feed a fixed viewport in.
vi.mock(`react-virtualized-auto-sizer`, () => ({
    default: ({
        children
    }: {
        children: (size: { width: number; height: number }) => React.ReactNode;
    }) => children({ width: 800, height: 600 })
}));

import Chat from "./Chat";
import type { ChatMessage, ChatUser } from "./types";

const USERS: Record<string, ChatUser> = {
    alice: { id: `alice`, name: `Alice` },
    bob: { id: `bob`, name: `Bob` },
    carol: { id: `carol`, name: `Carol` }
};

const baseTime = new Date(`2025-06-10T10:00:00Z`).getTime();

const makeMessage = (overrides: Partial<ChatMessage>): ChatMessage => ({
    id: `m-${Math.random().toString(36).slice(2)}`,
    authorId: `alice`,
    body: `hello`,
    createdAt: baseTime,
    ...overrides
});

describe(`Chat`, () => {
    it(`renders the empty state when there are no messages`, () => {
        render(<Chat messages={[]} users={USERS} currentUserId={`alice`} />);
        expect(screen.getByTestId(`chat-empty`)).toBeInTheDocument();
    });

    it(`renders each message with author, body, and timestamp`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `m1`, authorId: `alice`, body: `Hi from Alice` }),
            makeMessage({
                id: `m2`,
                authorId: `bob`,
                body: `Hey Alice!`,
                createdAt: baseTime + 60_000
            })
        ];
        const { container } = render(
            <Chat messages={messages} users={USERS} currentUserId={`alice`} />
        );
        const rows = container.querySelectorAll(`[data-testid="chat-message"]`);
        expect(rows.length).toBe(2);
        expect(screen.getByText(`Hi from Alice`)).toBeInTheDocument();
        expect(screen.getByText(`Hey Alice!`)).toBeInTheDocument();
        // Each row stamps the author id for downstream styling / actions.
        expect(rows[0]).toHaveAttribute(`data-author-id`, `alice`);
        expect(rows[1]).toHaveAttribute(`data-author-id`, `bob`);
    });

    it(`stamps data-mine on rows authored by the current user`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `m1`, authorId: `alice`, body: `mine` }),
            makeMessage({ id: `m2`, authorId: `bob`, body: `theirs` })
        ];
        const { container } = render(
            <Chat messages={messages} users={USERS} currentUserId={`alice`} />
        );
        const mine = container.querySelector(`[data-message-id="m1"]`);
        const theirs = container.querySelector(`[data-message-id="m2"]`);
        expect(mine).toHaveAttribute(`data-mine`, `true`);
        expect(theirs).not.toHaveAttribute(`data-mine`);
    });

    it(`inserts date dividers between messages from different days`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `d1`, body: `yesterday`, createdAt: baseTime }),
            makeMessage({
                id: `d2`,
                body: `today`,
                createdAt: baseTime + 86_400_000 * 2
            })
        ];
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                showDateDividers
            />
        );
        const dividers = container.querySelectorAll(`[data-testid="chat-date-divider"]`);
        // One divider preceding each day -> two dividers for two distinct days.
        expect(dividers.length).toBe(2);
    });

    it(`omits the dividers when showDateDividers is false`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `n1`, body: `a`, createdAt: baseTime }),
            makeMessage({
                id: `n2`,
                body: `b`,
                createdAt: baseTime + 86_400_000 * 2
            })
        ];
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                showDateDividers={false}
            />
        );
        expect(container.querySelectorAll(`[data-testid="chat-date-divider"]`).length).toBe(0);
    });

    it(`groups consecutive messages from the same author within the window`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `g1`, authorId: `alice`, body: `1`, createdAt: baseTime }),
            makeMessage({
                id: `g2`,
                authorId: `alice`,
                body: `2`,
                createdAt: baseTime + 60_000
            }),
            makeMessage({
                id: `g3`,
                authorId: `bob`,
                body: `3`,
                createdAt: baseTime + 120_000
            })
        ];
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                groupConsecutiveMessages
                showDateDividers={false}
            />
        );
        const g2 = container.querySelector(`[data-message-id="g2"]`);
        const g3 = container.querySelector(`[data-message-id="g3"]`);
        expect(g2).toHaveAttribute(`data-grouped`, `true`);
        // Author changes between g2 and g3 — grouping must reset.
        expect(g3).not.toHaveAttribute(`data-grouped`);
    });

    it(`sends the typed body and clears the composer on Enter`, async () => {
        const onSend = vi.fn();
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={onSend}
            />
        );
        const input = screen.getByTestId(`chat-composer-input`) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: `Hello world` } });
        await act(async () => {
            fireEvent.keyDown(input, { key: `Enter` });
        });
        expect(onSend).toHaveBeenCalledTimes(1);
        expect(onSend).toHaveBeenCalledWith({ body: `Hello world`, replyToId: undefined });
        expect(input.value).toBe(``);
    });

    it(`does not send on Shift+Enter (line break instead)`, () => {
        const onSend = vi.fn();
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={onSend}
            />
        );
        const input = screen.getByTestId(`chat-composer-input`) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: `line` } });
        fireEvent.keyDown(input, { key: `Enter`, shiftKey: true });
        expect(onSend).not.toHaveBeenCalled();
    });

    it(`does not allow sending empty messages`, () => {
        const onSend = vi.fn();
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={onSend}
            />
        );
        const sendButton = screen.getByTestId(`chat-composer-send`);
        expect(sendButton).toBeDisabled();
        const input = screen.getByTestId(`chat-composer-input`) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: `   ` } });
        fireEvent.keyDown(input, { key: `Enter` });
        expect(onSend).not.toHaveBeenCalled();
    });

    it(`hides the composer when readOnly is true`, () => {
        render(
            <Chat
                messages={[makeMessage({ id: `r1` })]}
                users={USERS}
                currentUserId={`alice`}
                readOnly
                onSend={vi.fn()}
            />
        );
        expect(screen.queryByTestId(`chat-composer-input`)).not.toBeInTheDocument();
    });

    it(`enforces maxBodyLength on the composer input`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={vi.fn()}
                maxBodyLength={5}
            />
        );
        const input = screen.getByTestId(`chat-composer-input`) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: `abcdefgh` } });
        expect(input.value).toBe(`abcde`);
        expect(screen.getByTestId(`chat-composer-counter`)).toHaveTextContent(`5 / 5`);
    });

    it(`renders reaction chips and toggles via onReact / onUnreact`, () => {
        const onReact = vi.fn();
        const onUnreact = vi.fn();
        const messages: ChatMessage[] = [
            makeMessage({
                id: `r1`,
                authorId: `bob`,
                body: `tada`,
                reactions: [
                    { emoji: `🎉`, userIds: [`alice`, `bob`] },
                    { emoji: `👍`, userIds: [`bob`] }
                ]
            })
        ];
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                onReact={onReact}
                onUnreact={onUnreact}
            />
        );
        const chips = Array.from(
            container.querySelectorAll<HTMLButtonElement>(
                `[data-chat-action="reaction-toggle"]`
            )
        );
        // Two distinct emojis -> two chips. The first (sorted by count) is the tada with 2 users.
        expect(chips.length).toBe(2);
        const tada = chips.find((c) => c.dataset.emoji === `🎉`)!;
        expect(tada).toHaveAttribute(`data-by-me`, `true`);
        fireEvent.click(tada);
        expect(onUnreact).toHaveBeenCalledWith(`r1`, `🎉`);
        expect(onReact).not.toHaveBeenCalled();
        const thumbs = chips.find((c) => c.dataset.emoji === `👍`)!;
        fireEvent.click(thumbs);
        expect(onReact).toHaveBeenCalledWith(`r1`, `👍`);
    });

    it(`shows a reply preview in the composer when reply is invoked`, async () => {
        const onSend = vi.fn();
        const original = makeMessage({ id: `o1`, authorId: `bob`, body: `original` });
        const { container } = render(
            <Chat
                messages={[original]}
                users={USERS}
                currentUserId={`alice`}
                onSend={onSend}
            />
        );
        // The reply button is hidden until hover but still present in the DOM —
        // CSS opacity transitions don't gate it.
        const replyBtn = container.querySelector(`[data-chat-action="reply"]`)!;
        fireEvent.click(replyBtn);
        expect(screen.getByTestId(`chat-composer-reply`)).toBeInTheDocument();
        // Sending should carry replyToId.
        const input = screen.getByTestId(`chat-composer-input`) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: `replying` } });
        await act(async () => {
            fireEvent.keyDown(input, { key: `Enter` });
        });
        expect(onSend).toHaveBeenCalledWith({ body: `replying`, replyToId: `o1` });
    });

    it(`renders the in-reply-to badge on a message that points to another`, () => {
        const original = makeMessage({ id: `t1`, authorId: `bob`, body: `original text` });
        const reply = makeMessage({
            id: `t2`,
            authorId: `alice`,
            body: `reply text`,
            replyToId: `t1`,
            createdAt: baseTime + 60_000
        });
        const { container } = render(
            <Chat messages={[original, reply]} users={USERS} currentUserId={`alice`} />
        );
        const replyRow = container.querySelector(`[data-message-id="t2"]`)!;
        expect(within(replyRow as HTMLElement).getByText(`original text`)).toBeInTheDocument();
    });

    it(`shows the typing indicator with the typing user's name`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                typingUserIds={[`bob`]}
            />
        );
        const indicator = screen.getByTestId(`chat-typing-indicator`);
        expect(indicator).toHaveTextContent(`Bob is typing…`);
    });

    it(`omits the current user from the typing indicator`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                typingUserIds={[`alice`, `bob`]}
            />
        );
        expect(screen.getByTestId(`chat-typing-indicator`)).toHaveTextContent(
            `Bob is typing…`
        );
    });

    it(`renders the failed-send retry affordance and calls onRetry`, () => {
        const onRetry = vi.fn();
        const messages: ChatMessage[] = [
            makeMessage({ id: `f1`, authorId: `alice`, body: `broken`, failed: true })
        ];
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                onRetry={onRetry}
            />
        );
        const retry = container.querySelector(`[data-chat-action="retry"]`)!;
        fireEvent.click(retry);
        expect(onRetry).toHaveBeenCalledWith(`f1`);
    });

    it(`calls loadOlder when the list mounts near the top with hasMore`, async () => {
        const loadOlder = vi.fn(() => Promise.resolve({ messages: [], hasMore: false }));
        render(
            <Chat
                messages={[makeMessage({ id: `o-1` })]}
                users={USERS}
                currentUserId={`alice`}
                loadOlder={loadOlder}
                hasMore
            />
        );
        // The VariableSizeList fires onItemsRendered on first paint; the
        // scrollTop is 0 (jsdom default) so loadOlder is allowed to fire.
        await act(async () => {
            await Promise.resolve();
        });
        expect(loadOlder).toHaveBeenCalled();
    });

    it(`shows the older-messages banner when hasMore is true`, () => {
        render(
            <Chat
                messages={[makeMessage({ id: `b1` })]}
                users={USERS}
                currentUserId={`alice`}
                hasMore
            />
        );
        expect(screen.getByTestId(`chat-older-banner`)).toBeInTheDocument();
    });

    // The react-window outer (scrollable) node carries inline `overflow` styling.
    const getScrollOuter = (): HTMLElement => {
        const outer = screen
            .getByTestId(`chat`)
            .querySelector<HTMLElement>(`div[style*="overflow"]`);
        if (!outer) throw new Error(`scroll outer not found`);
        return outer;
    };
    const stubScrollMetrics = (outer: HTMLElement, scrollHeight: number, clientHeight: number) => {
        Object.defineProperty(outer, `scrollHeight`, { value: scrollHeight, configurable: true });
        Object.defineProperty(outer, `clientHeight`, { value: clientHeight, configurable: true });
    };

    it(`raises the jump-to-latest pill when messages arrive while scrolled up, and clears it on click`, () => {
        const msgs = Array.from({ length: 5 }, (_, i) => makeMessage({ id: `m${i}` }));
        const { rerender } = render(
            <Chat messages={msgs} users={USERS} currentUserId={`alice`} />
        );
        const outer = getScrollOuter();
        // Simulate the user having scrolled far from the bottom → not sticky.
        // scrollTop must differ from the initial 0 or react-window skips onScroll.
        stubScrollMetrics(outer, 2000, 600);
        outer.scrollTop = 100;
        fireEvent.scroll(outer);
        expect(screen.queryByTestId(`chat-jump-to-latest`)).toBeNull();

        // Two new messages arrive while scrolled up.
        rerender(
            <Chat
                messages={[...msgs, makeMessage({ id: `n1` }), makeMessage({ id: `n2` })]}
                users={USERS}
                currentUserId={`alice`}
            />
        );
        const pill = screen.getByTestId(`chat-jump-to-latest`);
        expect(pill).toHaveTextContent(`2`); // counted the missed messages

        // Clicking the pill scrolls to bottom, restoring sticky + clearing count.
        fireEvent.click(pill);
        expect(screen.queryByTestId(`chat-jump-to-latest`)).toBeNull();
    });

    it(`single-flights loadOlder while a page is in flight (no duplicate loads on repeated near-top scrolls)`, async () => {
        // Capture the resolver in a single-element tuple so control-flow analysis
        // doesn't narrow it to `null` at the call site below: the executor runs
        // synchronously inside `new Promise`, but TS can't see that the callback
        // assignment happened. A boxed slot keeps the union intact.
        const loadGate: { resolve: (() => void) | null } = { resolve: null };
        const loadOlder = vi.fn(
            () =>
                new Promise<{ messages: ChatMessage[]; hasMore: boolean }>((resolve) => {
                    loadGate.resolve = () => resolve({ messages: [], hasMore: true });
                })
        );
        const msgs = Array.from({ length: 5 }, (_, i) => makeMessage({ id: `m${i}` }));
        render(
            <Chat
                messages={msgs}
                users={USERS}
                currentUserId={`alice`}
                loadOlder={loadOlder}
                hasMore
            />
        );
        // Mount fires onItemsRendered → one load (scrollTop 0). It never resolves.
        await act(async () => {
            await Promise.resolve();
        });
        const callsAfterMount = loadOlder.mock.calls.length;
        expect(callsAfterMount).toBeGreaterThanOrEqual(1);

        const outer = getScrollOuter();
        stubScrollMetrics(outer, 2000, 600);
        // Repeated near-top scrolls while the first load is in flight must NOT
        // trigger more loads (single-flight latch).
        outer.scrollTop = 10;
        fireEvent.scroll(outer);
        fireEvent.scroll(outer);
        await act(async () => {
            await Promise.resolve();
        });
        expect(loadOlder.mock.calls.length).toBe(callsAfterMount);
        loadGate.resolve?.();
    });

    // REACT-287: the row element TYPE must stay identity-stable so react-window
    // does not unmount+remount every visible row on a `messages` update (which
    // would wipe in-flight edit drafts / open popovers and tear down media DOM).
    it(`preserves existing row DOM nodes across a tail append (no remount)`, () => {
        const msgs = Array.from({ length: 4 }, (_, i) =>
            makeMessage({ id: `k${i}`, authorId: `bob`, body: `b${i}`, createdAt: baseTime + i * 1000 })
        );
        const { container, rerender } = render(
            <Chat messages={msgs} users={USERS} currentUserId={`alice`} showDateDividers={false} />
        );
        const before = container.querySelector(`[data-message-id="k1"]`);
        expect(before).not.toBeNull();
        rerender(
            <Chat
                messages={[...msgs, makeMessage({ id: `k9`, authorId: `bob`, body: `new`, createdAt: baseTime + 9000 })]}
                users={USERS}
                currentUserId={`alice`}
                showDateDividers={false}
            />
        );
        const after = container.querySelector(`[data-message-id="k1"]`);
        // Same DOM node reference ⇒ the fiber (and its local state) survived.
        expect(after).toBe(before);
    });

    // A11Y-289: rows carry role="listitem"; the virtualized container must supply
    // role="list" (aria-required-parent) and a polite live region must exist.
    it(`wraps rows in a role="list" container and exposes a polite live region`, () => {
        const { container } = render(
            <Chat
                messages={[makeMessage({ id: `l1`, authorId: `bob`, body: `hi` })]}
                users={USERS}
                currentUserId={`alice`}
            />
        );
        const list = container.querySelector(`[role="list"]`);
        expect(list).not.toBeNull();
        expect(list!.querySelector(`[role="listitem"]`)).not.toBeNull();
        const liveRegion = container.querySelector(`[role="log"][aria-live="polite"]`);
        expect(liveRegion).not.toBeNull();
    });

    // A11Y-294: when onMessageClick is wired, the row must be keyboard-operable.
    it(`activates onMessageClick from the keyboard (Enter) on a focusable row`, () => {
        const onMessageClick = vi.fn();
        const { container } = render(
            <Chat
                messages={[makeMessage({ id: `c1`, authorId: `bob`, body: `click me` })]}
                users={USERS}
                currentUserId={`alice`}
                onMessageClick={onMessageClick}
            />
        );
        const row = container.querySelector(`[data-message-id="c1"]`) as HTMLElement;
        expect(row).toHaveAttribute(`tabindex`, `0`);
        fireEvent.keyDown(row, { key: `Enter` });
        expect(onMessageClick).toHaveBeenCalledTimes(1);
        expect(onMessageClick.mock.calls[0]![0]).toMatchObject({ id: `c1` });
    });

    // UX-288: prepending older history must not jump the viewport — scrollTop is
    // compensated by the estimated height of the newly-inserted leading rows.
    it(`compensates scrollTop when older messages are prepended`, () => {
        const initial = [2, 3, 4].map((i) =>
            makeMessage({ id: `p${i}`, authorId: `bob`, body: `b${i}`, createdAt: baseTime + i * 1000 })
        );
        const { rerender } = render(
            <Chat messages={initial} users={USERS} currentUserId={`alice`} showDateDividers={false} />
        );
        const outer = getScrollOuter();
        stubScrollMetrics(outer, 2000, 600);
        outer.scrollTop = 40;
        fireEvent.scroll(outer); // register a scrolled-up (non-sticky) position
        const prepended = [0, 1].map((i) =>
            makeMessage({ id: `p${i}`, authorId: `bob`, body: `b${i}`, createdAt: baseTime + i * 1000 })
        );
        rerender(
            <Chat
                messages={[...prepended, ...initial]}
                users={USERS}
                currentUserId={`alice`}
                showDateDividers={false}
            />
        );
        // Two prepended rows at the default row height (68px) each.
        expect(outer.scrollTop).toBe(40 + 2 * 68);
    });

    // REACT-292: a recording in progress must release the mic when Chat unmounts.
    it(`stops the microphone stream when the composer unmounts mid-recording`, async () => {
        const trackStop = vi.fn();
        const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream;
        const getUserMedia = vi.fn(() => Promise.resolve(stream));
        Object.defineProperty(navigator, `mediaDevices`, {
            value: { getUserMedia },
            configurable: true
        });
        class FakeRecorder {
            public onstop: (() => void) | null = null;
            public ondataavailable: ((e: { data: { size: number } }) => void) | null = null;
            public state = `inactive`;
            public mimeType = `audio/webm`;
            public start = () => {
                this.state = `recording`;
            };
            public stop = () => {
                this.state = `inactive`;
                this.onstop?.();
            };
            public static isTypeSupported = () => true;
        }
        const originalRecorder = (globalThis as { MediaRecorder?: unknown }).MediaRecorder;
        (globalThis as { MediaRecorder?: unknown }).MediaRecorder =
            FakeRecorder as unknown as typeof MediaRecorder;

        const { unmount } = render(
            <Chat messages={[]} users={USERS} currentUserId={`alice`} onSend={vi.fn()} enableVoice />
        );
        await act(async () => {
            fireEvent.click(screen.getByTestId(`chat-composer-record`));
            await Promise.resolve();
        });
        unmount();
        expect(trackStop).toHaveBeenCalled();

        (globalThis as { MediaRecorder?: unknown }).MediaRecorder = originalRecorder;
    });

    // UX-293: the inline-edit textarea must not commit on Enter while an IME
    // composition is active (mirrors the composer's own guard).
    it(`does not commit an inline edit on Enter during IME composition`, async () => {
        const user = userEvent.setup();
        const onEdit = vi.fn();
        const { container } = render(
            <Chat
                messages={[makeMessage({ id: `e1`, authorId: `alice`, body: `hallo` })]}
                users={USERS}
                currentUserId={`alice`}
                onEdit={onEdit}
                onSend={vi.fn()}
            />
        );
        await user.click(container.querySelector(`[data-chat-action="more"]`) as HTMLElement);
        await user.click(await screen.findByText(`Edit`));
        const textarea = container.querySelector(
            `[data-chat-action="edit-textarea"]`
        ) as HTMLTextAreaElement;
        expect(textarea).toBeInTheDocument();
        fireEvent.change(textarea, { target: { value: `hallo welt` } });
        // Enter mid-composition: no submit, editor stays open.
        fireEvent.keyDown(textarea, { key: `Enter`, isComposing: true });
        expect(onEdit).not.toHaveBeenCalled();
        expect(container.querySelector(`[data-chat-action="edit-textarea"]`)).toBeInTheDocument();
        // A committed Enter (no composition) submits.
        fireEvent.keyDown(textarea, { key: `Enter` });
        expect(onEdit).toHaveBeenCalledWith(`e1`, `hallo welt`);
    });

    // REACT-287: an in-flight edit draft must survive an unrelated `messages`
    // update (row is re-rendered, never unmounted+remounted).
    it(`keeps an in-progress edit draft alive when a new message arrives`, async () => {
        const user = userEvent.setup();
        const base = [makeMessage({ id: `e1`, authorId: `alice`, body: `hallo` })];
        const { container, rerender } = render(
            <Chat
                messages={base}
                users={USERS}
                currentUserId={`alice`}
                onEdit={vi.fn()}
                onSend={vi.fn()}
                showDateDividers={false}
            />
        );
        await user.click(container.querySelector(`[data-chat-action="more"]`) as HTMLElement);
        await user.click(await screen.findByText(`Edit`));
        const textarea = container.querySelector(
            `[data-chat-action="edit-textarea"]`
        ) as HTMLTextAreaElement;
        fireEvent.change(textarea, { target: { value: `draft in progress` } });
        rerender(
            <Chat
                messages={[
                    ...base,
                    makeMessage({ id: `e2`, authorId: `bob`, body: `incoming`, createdAt: baseTime + 5000 })
                ]}
                users={USERS}
                currentUserId={`alice`}
                onEdit={vi.fn()}
                onSend={vi.fn()}
                showDateDividers={false}
            />
        );
        const after = container.querySelector(
            `[data-chat-action="edit-textarea"]`
        ) as HTMLTextAreaElement;
        expect(after).not.toBeNull();
        expect(after.value).toBe(`draft in progress`);
    });

    // A11Y-290: the media lightbox moves focus into itself on open and restores
    // it to the triggering thumbnail on close.
    it(`manages focus for the media lightbox (focus in on open, restore on close)`, async () => {
        const user = userEvent.setup();
        const messages: ChatMessage[] = [
            makeMessage({
                id: `img1`,
                authorId: `bob`,
                body: ``,
                attachments: [{ id: `a1`, kind: `image`, url: `/x.png`, name: `pic.png` }]
            })
        ];
        const { container } = render(
            <Chat messages={messages} users={USERS} currentUserId={`alice`} />
        );
        const thumb = container.querySelector(
            `[data-chat-action="attachment-image"]`
        ) as HTMLButtonElement;
        thumb.focus();
        expect(thumb).toHaveFocus();
        await user.click(thumb);
        const lightbox = screen.getByTestId(`chat-lightbox`);
        await act(async () => {
            await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
        });
        const closeBtn = within(lightbox).getByLabelText(`Close`);
        expect(closeBtn).toHaveFocus();
        await user.click(closeBtn);
        expect(screen.queryByTestId(`chat-lightbox`)).toBeNull();
        expect(thumb).toHaveFocus();
    });

    // I18N-168: message timestamps format via Intl using the provided locale
    // (honouring the locale's hour-cycle) instead of a hardcoded 24h HH:MM.
    it(`formats message timestamps using the provided locale`, () => {
        const at = new Date(`2025-06-10T13:30:00Z`).getTime();
        const { container } = render(
            <Chat
                messages={[makeMessage({ id: `tt`, authorId: `bob`, body: `hi`, createdAt: at })]}
                users={USERS}
                currentUserId={`alice`}
                locale={`en-US`}
            />
        );
        const row = container.querySelector(`[data-message-id="tt"]`) as HTMLElement;
        const expected = new Intl.DateTimeFormat(`en-US`, {
            hour: `numeric`,
            minute: `numeric`
        }).format(new Date(at));
        // en-US is a 12h locale, so the rendered time carries an AM/PM marker —
        // proof the value came from Intl and not the old zero-padded 24h format.
        expect(expected).toMatch(/[AP]M/);
        expect(row).toHaveTextContent(expected);
    });

    // API-299: a rejecting consumer onSend must surface an error in the composer
    // and keep the draft, rather than throwing an unhandled promise rejection.
    it(`surfaces a composer error and keeps the draft when onSend rejects`, async () => {
        const onSend = vi.fn(() => Promise.reject(new Error(`network down`)));
        render(<Chat messages={[]} users={USERS} currentUserId={`alice`} onSend={onSend} />);
        const input = screen.getByTestId(`chat-composer-input`) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: `will fail` } });
        await act(async () => {
            fireEvent.keyDown(input, { key: `Enter` });
        });
        expect(onSend).toHaveBeenCalledTimes(1);
        const alert = await screen.findByRole(`alert`);
        expect(alert).toHaveTextContent(/couldn't send/i);
        // Draft is preserved so the user can retry without retyping.
        expect(input.value).toBe(`will fail`);
    });

    // M4: a slow `onSend` must keep the composer inert (button disabled + Enter
    // no-op) so a second rapid submit cannot fire a duplicate send/upload.
    it(`single-flights onSend while it is in flight and re-enables after it settles`, async () => {
        let resolveSend: (() => void) | null = null;
        const onSend = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    resolveSend = () => resolve();
                })
        );
        render(<Chat messages={[]} users={USERS} currentUserId={`alice`} onSend={onSend} />);
        const input = screen.getByTestId(`chat-composer-input`) as HTMLTextAreaElement;
        const sendButton = screen.getByTestId(`chat-composer-send`);
        fireEvent.change(input, { target: { value: `slow message` } });

        // First submit starts the awaited send; it never resolves yet.
        await act(async () => {
            fireEvent.keyDown(input, { key: `Enter` });
        });
        expect(onSend).toHaveBeenCalledTimes(1);
        // While in flight the draft is kept but the Send button is disabled…
        expect(input.value).toBe(`slow message`);
        expect(sendButton).toBeDisabled();

        // …and a second Enter / click must NOT re-invoke onSend.
        await act(async () => {
            fireEvent.keyDown(input, { key: `Enter` });
        });
        fireEvent.click(sendButton);
        expect(onSend).toHaveBeenCalledTimes(1);

        // Resolving the send clears the draft and re-enables the composer.
        await act(async () => {
            resolveSend?.();
            await Promise.resolve();
        });
        expect(input.value).toBe(``);
        // Typing again shows the composer is interactive (sending latch cleared):
        // the Send button is enabled once there is content to send.
        fireEvent.change(input, { target: { value: `next` } });
        expect(sendButton).not.toBeDisabled();
    });
});

describe(`Chat bubbles layout`, () => {
    const messages: ChatMessage[] = [
        makeMessage({ id: `m1`, authorId: `alice`, body: `mine` }),
        makeMessage({ id: `m2`, authorId: `bob`, body: `theirs`, createdAt: baseTime + 60_000 })
    ];

    it(`aligns own messages right and others left`, () => {
        const { container } = render(
            <Chat messages={messages} users={USERS} currentUserId={`alice`} layout={`bubbles`} />
        );
        const mine = container.querySelector(`[data-message-id="m1"]`)!;
        const theirs = container.querySelector(`[data-message-id="m2"]`)!;
        expect(mine.className).toMatch(/justify-end/);
        expect(theirs.className).toMatch(/justify-start/);
    });

    it(`wraps each message body in a rounded bubble, tinted by ownership`, () => {
        const { container } = render(
            <Chat messages={messages} users={USERS} currentUserId={`alice`} layout={`bubbles`} />
        );
        const mine = container.querySelector(`[data-message-id="m1"]`)!;
        const theirs = container.querySelector(`[data-message-id="m2"]`)!;
        // A rounded bubble exists in each row…
        expect(mine.querySelector(`[class*="rounded-2xl"]`)).not.toBeNull();
        expect(theirs.querySelector(`[class*="rounded-2xl"]`)).not.toBeNull();
        // …and the tint differs by ownership (own = primary, other = muted).
        expect(mine.querySelector(`[class*="bg-primary"]`)).not.toBeNull();
        expect(theirs.querySelector(`[class*="bg-muted"]`)).not.toBeNull();
        expect(screen.getByText(`mine`)).toBeInTheDocument();
        expect(screen.getByText(`theirs`)).toBeInTheDocument();
    });

    it(`defaults to the rows layout (no per-side alignment)`, () => {
        const { container } = render(
            <Chat messages={messages} users={USERS} currentUserId={`alice`} />
        );
        const mine = container.querySelector(`[data-message-id="m1"]`)!;
        expect(mine.className).not.toMatch(/justify-end/);
    });

    it(`gives the own-message hover toolbar its own text colour (not the bubble's)`, () => {
        // The toolbar lives INSIDE the own bubble, which sets
        // text-primary-foreground; without an explicit text-foreground the icons
        // would inherit that colour and vanish against the toolbar's bg-background.
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                layout={`bubbles`}
                onReact={() => {}}
            />
        );
        const mine = container.querySelector(`[data-message-id="m1"]`)!;
        const toolbar = mine.querySelector(`[data-chat-action="row-actions"]`);
        expect(toolbar).not.toBeNull();
        expect(toolbar!.className).toMatch(/text-foreground/);
    });

    it(`positions the hover toolbar on the inner side per ownership`, () => {
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                layout={`bubbles`}
                onReact={() => {}}
            />
        );
        const mineToolbar = container
            .querySelector(`[data-message-id="m1"]`)!
            .querySelector(`[data-chat-action="row-actions"]`)!;
        const theirToolbar = container
            .querySelector(`[data-message-id="m2"]`)!
            .querySelector(`[data-chat-action="row-actions"]`)!;
        // own → inline-end of the end-aligned bubble; other → inline-start of the
        // start bubble. Logical utilities so the strip mirrors under dir="rtl".
        expect(mineToolbar.className).toMatch(/end-full/);
        expect(theirToolbar.className).toMatch(/start-full/);
    });

    it(`suppresses the author name and tightens padding for grouped bubbles`, () => {
        const burst: ChatMessage[] = [
            makeMessage({ id: `g1`, authorId: `alice`, body: `first`, createdAt: baseTime }),
            makeMessage({ id: `g2`, authorId: `alice`, body: `second`, createdAt: baseTime + 10_000 }),
            makeMessage({ id: `g3`, authorId: `bob`, body: `third`, createdAt: baseTime + 20_000 })
        ];
        // currentUser is neither author → all messages render on the "other" side,
        // so the author-name span is in play (it is suppressed for own messages).
        const { container } = render(
            <Chat messages={burst} users={USERS} currentUserId={`carol`} layout={`bubbles`} />
        );
        const g1 = container.querySelector<HTMLElement>(`[data-message-id="g1"]`)!;
        const g2 = container.querySelector<HTMLElement>(`[data-message-id="g2"]`)!;
        expect(g2).toHaveAttribute(`data-grouped`, `true`);
        expect(g1).not.toHaveAttribute(`data-grouped`, `true`);
        expect(g2.className).toMatch(/pt-0\.5/);
        // First of the burst shows the author name; the grouped one does not repeat it.
        expect(within(g1).queryByText(`Alice`)).not.toBeNull();
        expect(within(g2).queryByText(`Alice`)).toBeNull();
    });

    it(`renders a voice transcript inside the bubble`, () => {
        const withVoice: ChatMessage[] = [
            makeMessage({
                id: `v1`,
                authorId: `bob`,
                body: ``,
                attachments: [
                    {
                        id: `a1`,
                        kind: `voice`,
                        transcript: `hallo welt`,
                        transcriptStatus: `done`,
                        url: `/a.ogg`,
                        name: `a.ogg`
                    }
                ]
            })
        ];
        const { container } = render(
            <Chat messages={withVoice} users={USERS} currentUserId={`alice`} layout={`bubbles`} />
        );
        const transcript = container.querySelector(`[data-testid="chat-transcript"]`);
        expect(transcript).not.toBeNull();
        expect(transcript!.textContent).toContain(`hallo welt`);
        // …and it lives inside the message row (not floating elsewhere).
        expect(container.querySelector(`[data-message-id="v1"]`)!.contains(transcript)).toBe(true);
    });

    it(`styles the reply preview per ownership inside the bubble`, () => {
        const withReplies: ChatMessage[] = [
            makeMessage({ id: `r0`, authorId: `bob`, body: `original question` }),
            makeMessage({
                id: `m1`,
                authorId: `alice`,
                body: `my answer`,
                replyToId: `r0`,
                createdAt: baseTime + 1000
            }),
            makeMessage({
                id: `m2`,
                authorId: `bob`,
                body: `their answer`,
                replyToId: `r0`,
                createdAt: baseTime + 2000
            })
        ];
        const { container } = render(
            <Chat messages={withReplies} users={USERS} currentUserId={`alice`} layout={`bubbles`} />
        );
        const mine = container.querySelector(`[data-message-id="m1"]`)!;
        const theirs = container.querySelector(`[data-message-id="m2"]`)!;
        // own reply preview tints against the primary bubble; other against muted.
        expect(mine.querySelector(`[class*="border-primary-foreground"]`)).not.toBeNull();
        expect(theirs.querySelector(`[class*="border-foreground"]`)).not.toBeNull();
    });
});
