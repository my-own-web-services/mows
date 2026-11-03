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

    it(`tucks the reaction strip into the bubble's corner (Signal-style overlap)`, () => {
        const withReactions: ChatMessage[] = [
            makeMessage({
                id: `mine`,
                authorId: `alice`,
                body: `mine`,
                reactions: [{ emoji: `🎉`, userIds: [`bob`] }]
            }),
            makeMessage({
                id: `theirs`,
                authorId: `bob`,
                body: `theirs`,
                createdAt: baseTime + 1000,
                reactions: [{ emoji: `👍`, userIds: [`alice`] }]
            })
        ];
        const { container } = render(
            <Chat
                messages={withReactions}
                users={USERS}
                currentUserId={`alice`}
                layout={`bubbles`}
            />
        );
        const mineStrip = container
            .querySelector(`[data-message-id="mine"]`)!
            .querySelector(`ul`)!;
        const theirStrip = container
            .querySelector(`[data-message-id="theirs"]`)!
            .querySelector(`ul`)!;
        // Overlap onto the bubble: negative top margin + a stacking context so the
        // strip paints on top, and no detached `mt-1` row.
        expect(mineStrip.className).toMatch(/-mt-2\.5/);
        expect(mineStrip.className).toMatch(/z-10/);
        expect(mineStrip.className).not.toMatch(/mt-1/);
        // Corner inset follows ownership: own → trailing (me-2), other → leading.
        expect(mineStrip.className).toMatch(/me-2/);
        expect(theirStrip.className).toMatch(/ms-2/);
        // Each chip gets a background-coloured ring so the overlap reads as
        // "punched into" the bubble in both themes.
        const mineChip = mineStrip.querySelector(`[data-chat-action="reaction-toggle"]`)!;
        expect(mineChip.className).toMatch(/ring-background/);
        expect(mineChip.className).toMatch(/ring-2/);
    });

    it(`paints reaction chips with opaque fills (no bubble bleed-through)`, () => {
        // Overlapping the bubble edge means translucent tints (bg-primary/15,
        // bg-muted/60) would let the bubble colour shine through the top half of
        // the chip — fills must be solid color-mix equivalents instead.
        const withReactions: ChatMessage[] = [
            makeMessage({
                id: `mixed`,
                authorId: `bob`,
                body: `hi`,
                reactions: [
                    { emoji: `👍`, userIds: [`alice`] },
                    { emoji: `🎉`, userIds: [`bob`] }
                ]
            })
        ];
        const { container } = render(
            <Chat
                messages={withReactions}
                users={USERS}
                currentUserId={`alice`}
                layout={`bubbles`}
            />
        );
        const chips = container.querySelectorAll(`[data-chat-action="reaction-toggle"]`);
        expect(chips.length).toBe(2);
        for (const chip of chips) {
            expect(chip.className).toMatch(/bg-\[color-mix\(/);
            expect(chip.className).not.toMatch(/bg-primary\/15/);
            expect(chip.className).not.toMatch(/bg-muted\/60/);
        }
    });

    it(`keeps the rows-layout reaction strip detached (no bubble overlap)`, () => {
        const withReactions: ChatMessage[] = [
            makeMessage({
                id: `r1`,
                authorId: `bob`,
                body: `row`,
                reactions: [{ emoji: `🎉`, userIds: [`alice`] }]
            })
        ];
        const { container } = render(
            <Chat messages={withReactions} users={USERS} currentUserId={`alice`} />
        );
        const strip = container.querySelector(`[data-message-id="r1"]`)!.querySelector(`ul`)!;
        // The default rows layout stays as before: a plain mt-1 row, no overlap /
        // stacking / corner-inset / ring styling.
        expect(strip.className).toMatch(/mt-1/);
        expect(strip.className).not.toMatch(/-mt-2\.5/);
        expect(strip.className).not.toMatch(/z-10/);
        const chip = strip.querySelector(`[data-chat-action="reaction-toggle"]`)!;
        expect(chip.className).not.toMatch(/ring-background/);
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

    // Bug fix: on an OWN (primary/brand-coloured) bubble a `text-muted-foreground`
    // transcript note is grey-on-orange and unreadable. It must switch to an
    // on-primary token; on other/neutral bubbles it stays the readable grey.
    it(`styles the transcript "unavailable" note per ownership (readable on the primary bubble)`, () => {
        const withFailedVoice: ChatMessage[] = [
            makeMessage({
                id: `mine`,
                authorId: `alice`,
                body: ``,
                attachments: [
                    {
                        id: `a1`,
                        kind: `voice`,
                        transcriptStatus: `failed`,
                        url: `/mine.ogg`,
                        name: `mine.ogg`
                    }
                ]
            }),
            makeMessage({
                id: `theirs`,
                authorId: `bob`,
                body: ``,
                createdAt: baseTime + 1000,
                attachments: [
                    {
                        id: `a2`,
                        kind: `voice`,
                        transcriptStatus: `failed`,
                        url: `/theirs.ogg`,
                        name: `theirs.ogg`
                    }
                ]
            })
        ];
        const { container } = render(
            <Chat
                messages={withFailedVoice}
                users={USERS}
                currentUserId={`alice`}
                layout={`bubbles`}
                strings={{ transcriptUnavailable: `Transkription nicht möglich.` }}
            />
        );
        const mineNote = within(
            container.querySelector<HTMLElement>(`[data-message-id="mine"]`)!
        ).getByText(`Transkription nicht möglich.`);
        const theirNote = within(
            container.querySelector<HTMLElement>(`[data-message-id="theirs"]`)!
        ).getByText(`Transkription nicht möglich.`);
        // Own bubble is primary-tinted → on-primary foreground, never grey.
        expect(mineNote.className).toMatch(/text-primary-foreground\/70/);
        expect(mineNote.className).not.toMatch(/text-muted-foreground/);
        // Other bubble is neutral → keep the muted-but-readable grey.
        expect(theirNote.className).toMatch(/text-muted-foreground/);
        expect(theirNote.className).not.toMatch(/text-primary-foreground/);
    });

    it(`applies the same ownership tone to the pending transcript note`, () => {
        const withPendingVoice: ChatMessage[] = [
            makeMessage({
                id: `mine`,
                authorId: `alice`,
                body: ``,
                attachments: [
                    {
                        id: `a1`,
                        kind: `voice`,
                        transcriptStatus: `pending`,
                        url: `/mine.ogg`,
                        name: `mine.ogg`
                    }
                ]
            })
        ];
        const { container } = render(
            <Chat
                messages={withPendingVoice}
                users={USERS}
                currentUserId={`alice`}
                layout={`bubbles`}
                strings={{ transcribing: `Transkription läuft …` }}
            />
        );
        const note = within(
            container.querySelector<HTMLElement>(`[data-message-id="mine"]`)!
        ).getByText(`Transkription läuft …`);
        expect(note.className).toMatch(/text-primary-foreground\/70/);
        expect(note.className).not.toMatch(/text-muted-foreground/);
    });

    it(`keeps the transcript note grey in the rows layout (no on-primary override)`, () => {
        const withFailedVoice: ChatMessage[] = [
            makeMessage({
                id: `mine`,
                authorId: `alice`,
                body: ``,
                attachments: [
                    {
                        id: `a1`,
                        kind: `voice`,
                        transcriptStatus: `failed`,
                        url: `/mine.ogg`,
                        name: `mine.ogg`
                    }
                ]
            })
        ];
        // No `layout` → rows: even an own message keeps the muted grey (there is
        // no primary bubble background to fight for contrast against).
        const { container } = render(
            <Chat
                messages={withFailedVoice}
                users={USERS}
                currentUserId={`alice`}
                strings={{ transcriptUnavailable: `Transkription nicht möglich.` }}
            />
        );
        const note = within(
            container.querySelector<HTMLElement>(`[data-message-id="mine"]`)!
        ).getByText(`Transkription nicht möglich.`);
        expect(note.className).toMatch(/text-muted-foreground/);
        expect(note.className).not.toMatch(/text-primary-foreground/);
    });

    // Bug fix: an image with an unusual aspect ratio must FILL the bubble width
    // (no right-side whitespace strip). Percentage max-widths are IGNORED during
    // intrinsic (shrink-to-fit) sizing, so the fix is: the image button spans the
    // bubble (w-full), the img sizes itself (w-auto, max-w-full, max-h-80), and
    // an explicit aspect-ratio set on load transfers the max-h cap into the
    // intrinsic width so the w-fit bubble hugs the DRAWN image size.
    it(`makes an image attachment fill the bubble width (no right-side gap)`, () => {
        const withImage: ChatMessage[] = [
            makeMessage({
                id: `img1`,
                authorId: `alice`,
                body: ``,
                attachments: [
                    { id: `a1`, kind: `image`, url: `/wide.png`, name: `wide.png` }
                ]
            })
        ];
        const { container } = render(
            <Chat messages={withImage} users={USERS} currentUserId={`alice`} layout={`bubbles`} />
        );
        const button = container.querySelector<HTMLElement>(
            `[data-chat-action="attachment-image"]`
        )!;
        // In bubbles the button spans the bubble width (w-full), clamped by max-w-full.
        // `(?<!-)` so `max-w-full` (a substring) doesn't satisfy the `w-full` check.
        expect(button.className).toMatch(/(?<!-)\bw-full\b/);
        expect(button.className).toMatch(/max-w-full/);
        expect(button.className).not.toMatch(/\bw-fit\b/);
        const img = button.querySelector(`img`)!;
        // The image sizes itself (w-auto) within the bubble (max-w-full) and the
        // height cap (max-h-80); object-contain scales rather than crops. The
        // percentage-min() max-width is gone — it broke intrinsic sizing.
        expect(img.className).toMatch(/\bw-auto\b/);
        expect(img.className).toMatch(/max-w-full/);
        expect(img.className).toMatch(/max-h-80/);
        expect(img.className).toMatch(/object-contain/);
        expect(img.className).toMatch(/h-auto/);
        expect(img.className).not.toMatch(/object-cover/);
        expect(img.className).not.toMatch(/max-w-\[min/);
        // On load, the natural dimensions become an explicit aspect-ratio so the
        // max-h cap transfers into the intrinsic width (bubble hugs drawn size).
        Object.defineProperty(img, `naturalWidth`, { value: 1200, configurable: true });
        Object.defineProperty(img, `naturalHeight`, { value: 800, configurable: true });
        fireEvent.load(img);
        expect(img.style.aspectRatio).toBe(`1200 / 800`);
    });

    // Signal behaviour: the image drives the bubble width; a caption must not
    // widen the bubble past the image (w-0 kills its intrinsic contribution,
    // min-w-full stretches it back to the image-driven width so it wraps).
    it(`wraps the caption within the image-driven bubble width`, () => {
        const withCaption: ChatMessage[] = [
            makeMessage({
                id: `cap1`,
                authorId: `alice`,
                body: `a rather long caption that would otherwise widen the bubble`,
                attachments: [
                    { id: `a1`, kind: `image`, url: `/wide.png`, name: `wide.png` }
                ]
            }),
            makeMessage({
                id: `plain1`,
                authorId: `alice`,
                body: `plain text message`,
                createdAt: baseTime + 1000
            })
        ];
        const { container } = render(
            <Chat messages={withCaption} users={USERS} currentUserId={`alice`} layout={`bubbles`} />
        );
        const caption = within(
            container.querySelector<HTMLElement>(`[data-message-id="cap1"]`)!
        ).getByText(/rather long caption/);
        expect(caption.className).toMatch(/\bw-0\b/);
        expect(caption.className).toMatch(/min-w-full/);
        // A text-only bubble keeps its normal text-driven sizing.
        const plain = within(
            container.querySelector<HTMLElement>(`[data-message-id="plain1"]`)!
        ).getByText(`plain text message`);
        expect(plain.className).not.toMatch(/\bw-0\b/);
        expect(plain.className).not.toMatch(/min-w-full/);
    });

    // Rows layout must be unchanged: w-fit thumbnail with the original fixed
    // thumbnail box (object-cover crop, 20rem cap) and no aspect-ratio wiring.
    it(`keeps the rows-layout image thumbnail unchanged (w-fit, original box)`, () => {
        const withImage: ChatMessage[] = [
            makeMessage({
                id: `img1`,
                authorId: `alice`,
                body: ``,
                attachments: [
                    { id: `a1`, kind: `image`, url: `/wide.png`, name: `wide.png` }
                ]
            })
        ];
        const { container } = render(
            <Chat messages={withImage} users={USERS} currentUserId={`alice`} />
        );
        const button = container.querySelector<HTMLElement>(
            `[data-chat-action="attachment-image"]`
        )!;
        expect(button.className).toMatch(/\bw-fit\b/);
        // `(?<!-)` so `max-w-full` (a substring) doesn't falsely match `w-full`.
        expect(button.className).not.toMatch(/(?<!-)\bw-full\b/);
        const img = button.querySelector(`img`)!;
        expect(img.className).toMatch(/object-cover/);
        expect(img.className).toMatch(/max-h-60/);
        expect(img.className).toMatch(/max-w-\[min\(20rem,100%\)\]/);
        // No aspect-ratio handler in rows: a load event leaves the style alone.
        Object.defineProperty(img, `naturalWidth`, { value: 1200, configurable: true });
        Object.defineProperty(img, `naturalHeight`, { value: 800, configurable: true });
        fireEvent.load(img);
        expect(img.style.aspectRatio).toBe(``);
    });

    // Image avatars: when a ChatUser carries an avatarUrl and showAvatars is on,
    // the author avatar renders that image (cropped to the circle) instead of the
    // initial. Only the non-own author gets an avatar in the bubbles layout.
    const AVATAR_USERS: Record<string, ChatUser> = {
        alice: { id: `alice`, name: `Alice`, avatarUrl: `/api/staff/1/avatar` },
        bob: { id: `bob`, name: `Bob`, avatarUrl: `/api/customers/2/avatar` }
    };

    it(`renders an image avatar for the other author when showAvatars + avatarUrl are set (bubbles)`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `m1`, authorId: `bob`, body: `hi from bob` })
        ];
        render(
            <Chat
                messages={messages}
                users={AVATAR_USERS}
                currentUserId={`alice`}
                showAvatars
                layout={`bubbles`}
            />
        );
        // The avatar image is keyed by the author's name (alt).
        const img = screen.getByAltText(`Bob`);
        expect(img.tagName).toBe(`IMG`);
        expect(img).toHaveAttribute(`src`, `/api/customers/2/avatar`);
        expect(img.className).toMatch(/object-cover/);
    });

    it(`does not render an avatar for own messages in the bubbles layout`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `m1`, authorId: `alice`, body: `mine` })
        ];
        render(
            <Chat
                messages={messages}
                users={AVATAR_USERS}
                currentUserId={`alice`}
                showAvatars
                layout={`bubbles`}
            />
        );
        // Own bubbles are right-aligned without an avatar → no Alice image.
        expect(screen.queryByAltText(`Alice`)).toBeNull();
    });

    it(`renders image avatars for every author in the rows layout`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `m1`, authorId: `alice`, body: `mine` }),
            makeMessage({ id: `m2`, authorId: `bob`, body: `theirs`, createdAt: baseTime + 60_000 })
        ];
        render(
            <Chat
                messages={messages}
                users={AVATAR_USERS}
                currentUserId={`alice`}
                showAvatars
                layout={`rows`}
            />
        );
        // rows layout shows an avatar for both the own and the other author.
        expect(screen.getByAltText(`Alice`)).toHaveAttribute(`src`, `/api/staff/1/avatar`);
        expect(screen.getByAltText(`Bob`)).toHaveAttribute(`src`, `/api/customers/2/avatar`);
    });

    it(`falls back to the initial when a user has no avatarUrl`, () => {
        const messages: ChatMessage[] = [
            makeMessage({ id: `m1`, authorId: `carol`, body: `no picture` })
        ];
        const { container } = render(
            <Chat
                messages={messages}
                users={USERS}
                currentUserId={`alice`}
                showAvatars
                layout={`bubbles`}
            />
        );
        // No image avatar; the initial "C" renders instead.
        expect(screen.queryByAltText(`Carol`)).toBeNull();
        expect(within(container).getByText(`C`)).toBeInTheDocument();
    });
});

// TODO 19 — composer hint visibility control (flush footer alignment).
describe(`Chat — composer hint control`, () => {
    it(`shows the visible hint line by default`, () => {
        render(<Chat messages={[]} users={USERS} currentUserId={`alice`} onSend={vi.fn()} />);
        const hint = screen.getByTestId(`chat-composer-hint`);
        expect(hint).toBeInTheDocument();
        // Visible → NOT screen-reader-only.
        expect(hint.className).not.toContain(`sr-only`);
        expect(hint).toHaveTextContent(/Enter to send/i);
    });

    it(`hides the hint from the visible layout when showComposerHint is false, keeping it accessible`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={vi.fn()}
                showComposerHint={false}
            />
        );
        // The hint text stays in the DOM (aria-describedby target) but sr-only so
        // it contributes no layout height — that is what lets the composer sit
        // flush with a neighbouring footer.
        const hint = screen.getByTestId(`chat-composer-hint`);
        expect(hint).toBeInTheDocument();
        expect(hint.className).toContain(`sr-only`);
        // Keyboard behaviour is still exposed on the textarea itself.
        const textarea = screen.getByTestId(`chat-composer-input`);
        expect(textarea).toHaveAttribute(`aria-keyshortcuts`, `Enter Shift+Enter`);
        expect(textarea).toHaveAttribute(`aria-describedby`, hint.id);
    });

    it(`keeps the character counter visible even when the hint is hidden`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={vi.fn()}
                showComposerHint={false}
                maxBodyLength={100}
            />
        );
        // Counter must not disappear with the hint — an active input limit stays
        // visible.
        const counter = screen.getByTestId(`chat-composer-counter`);
        expect(counter).toBeInTheDocument();
        expect(counter).toHaveTextContent(`0 / 100`);
        // The hint text is still sr-only, not shown.
        expect(screen.getByTestId(`chat-composer-hint`).className).toContain(`sr-only`);
    });
});

describe(`Chat — composer row alignment`, () => {
    // The composer row is `items-end` so the buttons stay next to the LAST line
    // once the textarea grows. That only reads as one line when the buttons are
    // exactly as tall as the single-line field: with `icon` (36px) against a
    // `min-h-[40px]` field they sat flush at the bottom and 4px lower at the
    // top, putting their centre 2px below the field's — the row looked like it
    // had less air below than above.
    //
    // jsdom computes no layout, so this asserts the classes that produce the
    // heights. The rendered geometry is covered downstream by the consuming
    // app's browser test (firstdorsal-web, e2e/portal-layout.spec.ts).
    it(`sizes every composer button to the single-line height of the input`, () => {
        render(
            <Chat
                messages={[]}
                users={USERS}
                currentUserId={`alice`}
                onSend={vi.fn()}
                enableAttachments
                enableVoice
                enableEmojiPicker
            />
        );

        const input = screen.getByTestId(`chat-composer-input`);
        expect(input.className, `the single-line height the buttons match`).toContain(
            `min-h-[40px]`
        );

        // `size-10` is 40px — the `icon-lg` variant. `h-9 w-9` (the `icon`
        // variant) would be 36px and put the row out of alignment again.
        for (const testId of [
            `chat-composer-attach`,
            `chat-composer-record`,
            `chat-composer-emoji`,
            `chat-composer-send`
        ]) {
            const button = screen.queryByTestId(testId);
            if (!button) continue;
            expect(
                button.className,
                `${testId} must be 40px tall to sit on the input's line`
            ).toContain(`size-10`);
            expect(button.className, `${testId} still carries the 36px icon size`).not.toContain(
                `h-9`
            );
        }
    });
});
