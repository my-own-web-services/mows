import { ArrowDown, Loader2 } from "lucide-react";
import {
    forwardRef,
    useCallback,
    useContext,
    useEffect,
    useImperativeHandle,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type ForwardedRef,
    type ReactNode
} from "react";
import AutoSizer from "react-virtualized-auto-sizer";
import {
    VariableSizeList,
    type ListChildComponentProps,
    type ListOnItemsRenderedProps
} from "react-window";
import { cn } from "@/lib/utils";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import type { EmojiPickerStrings } from "../../input/emojiPicker/types";
import { Button } from "../../ui/button";
import Composer, { type ComposerHandle } from "./Composer";
import DateDivider from "./DateDivider";
import { MediaLightbox, type LightboxSource } from "./media";
import MessageRow from "./MessageRow";
import TypingIndicator from "./TypingIndicator";
import {
    DEFAULT_AVAILABLE_REACTIONS,
    DEFAULT_CHAT_STRINGS,
    type ChatLayout,
    type ChatMessage,
    type ChatProps,
    type ChatSendInput,
    type ChatStrings,
    type ChatUser
} from "./types";

interface MessageRowItem {
    readonly kind: `message`;
    readonly message: ChatMessage;
    readonly index: number;
    /** Same author as the previous message and within the grouping window. */
    readonly grouped: boolean;
}

interface DateDividerItem {
    readonly kind: `divider`;
    readonly date: Date;
}

type RenderRow = MessageRowItem | DateDividerItem;

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const NEAR_TOP_TRIGGER_PX = 80;
const NEAR_BOTTOM_TRIGGER_PX = 60;
const DEFAULT_ROW_HEIGHT = 68;
const DEFAULT_DIVIDER_HEIGHT = 36;

const sameDay = (a: number, b: number): boolean => {
    const da = new Date(a);
    const db = new Date(b);
    return (
        da.getFullYear() === db.getFullYear() &&
        da.getMonth() === db.getMonth() &&
        da.getDate() === db.getDate()
    );
};

const buildRenderRows = (
    messages: ReadonlyArray<ChatMessage>,
    showDateDividers: boolean,
    groupConsecutiveMessages: boolean
): ReadonlyArray<RenderRow> => {
    const rows: RenderRow[] = [];
    for (let i = 0; i < messages.length; i++) {
        const msg = messages[i]!;
        const prev = messages[i - 1];
        if (showDateDividers && (i === 0 || !sameDay(prev!.createdAt, msg.createdAt))) {
            rows.push({ kind: `divider`, date: new Date(msg.createdAt) });
        }
        // A message is "grouped" with the previous one (no avatar / header)
        // when it shares an author *and* it falls within a short window;
        // any inserted date divider breaks the burst, since visually they
        // belong on different days.
        const lastRow = rows[rows.length - 1];
        const groupedWithPrev =
            groupConsecutiveMessages &&
            prev !== undefined &&
            prev.authorId === msg.authorId &&
            msg.createdAt - prev.createdAt < GROUP_WINDOW_MS &&
            lastRow !== undefined &&
            lastRow.kind === `message`;
        rows.push({ kind: `message`, message: msg, index: i, grouped: groupedWithPrev });
    }
    return rows;
};

const rowKeyOf = (row: RenderRow): string =>
    row.kind === `divider` ? `d:${row.date.getTime()}` : `m:${row.message.id}`;

/**
 * Everything a row needs to render, funnelled through react-window's
 * `itemData` so the row component TYPE stays identity-stable across renders.
 * react-window v1 uses `children` as the element type
 * (`createElement(children, …)`), so a fresh renderer closure on every
 * `messages` update would unmount+remount every visible row — wiping in-flight
 * edit drafts / open popovers and tearing down media DOM per streamed token.
 * A module-level `Row` + changing `itemData` keeps the type stable while the
 * data flows through props.
 */
interface RowData {
    readonly renderRows: ReadonlyArray<RenderRow>;
    readonly users: Readonly<Record<string, ChatUser>>;
    readonly currentUserId: string;
    readonly messageById: Map<string, ChatMessage>;
    readonly strings: ChatStrings;
    readonly locale?: string;
    readonly emojiPickerStrings?: Partial<EmojiPickerStrings>;
    readonly showAvatars: boolean;
    readonly layout: ChatLayout;
    readonly readOnly?: boolean;
    readonly availableReactions: ReadonlyArray<string>;
    readonly onReact?: (messageId: string, emoji: string) => void | Promise<void>;
    readonly onUnreact?: (messageId: string, emoji: string) => void | Promise<void>;
    readonly onReplyClick?: (message: ChatMessage) => void;
    readonly onEdit?: (messageId: string, body: string) => void | Promise<void>;
    readonly onDelete?: (messageId: string) => void | Promise<void>;
    readonly onRetry?: (messageId: string) => void | Promise<void>;
    readonly onMessageClick?: (message: ChatMessage) => void;
    readonly onOpenMedia: (source: LightboxSource) => void;
    readonly renderMessageExtra?: (message: ChatMessage) => ReactNode;
    readonly setMeasured: (key: string, height: number) => void;
}

const Row = ({ index, style, data }: ListChildComponentProps<RowData>): ReactNode => {
    const row = data.renderRows[index]!;
    const key = rowKeyOf(row);
    if (row.kind === `divider`) {
        return (
            <div style={style}>
                <div
                    ref={(node) => {
                        if (!node) return;
                        const h = node.getBoundingClientRect().height;
                        if (h > 0) data.setMeasured(key, h);
                    }}
                >
                    <DateDivider
                        date={row.date}
                        locale={data.locale}
                        strings={{ today: data.strings.today, yesterday: data.strings.yesterday }}
                    />
                </div>
            </div>
        );
    }
    const author = data.users[row.message.authorId];
    const replyTarget = row.message.replyToId
        ? data.messageById.get(row.message.replyToId)
        : undefined;
    const replyAuth = replyTarget ? data.users[replyTarget.authorId] : undefined;
    return (
        <div style={style}>
            <MessageRow
                index={row.index}
                message={row.message}
                author={author}
                currentUserId={data.currentUserId}
                replyTo={replyTarget}
                replyAuthor={replyAuth}
                grouped={row.grouped}
                showAvatar={data.showAvatars}
                layout={data.layout}
                strings={data.strings}
                locale={data.locale}
                emojiPickerStrings={data.emojiPickerStrings}
                readOnly={data.readOnly}
                availableReactions={data.availableReactions}
                onReact={data.onReact}
                onUnreact={data.onUnreact}
                onReplyClick={data.onReplyClick}
                onEdit={data.onEdit}
                onDelete={data.onDelete}
                onRetry={data.onRetry}
                onClick={data.onMessageClick}
                onOpenMedia={data.onOpenMedia}
                renderMessageExtra={data.renderMessageExtra}
                readByLabel={data.strings.readByLabel}
                onMeasured={(_idx, height) => data.setMeasured(key, height)}
            />
        </div>
    );
};

// Supplies the ARIA list container role so the `role="listitem"` rows in
// MessageRow have a required parent (axe `aria-required-parent`), and doubles
// as a polite log so assistive tech is notified of the message stream.
const ListInner = forwardRef<HTMLDivElement, React.HTMLProps<HTMLDivElement>>(
    ({ children, ...rest }, listRef: ForwardedRef<HTMLDivElement>) => (
        <div ref={listRef} role={`list`} {...rest}>
            {children}
        </div>
    )
);
ListInner.displayName = `ChatListInner`;

export interface ChatHandle {
    /** Focus the composer textarea. */
    readonly focus: () => void;
    /** Scroll the message list to the most recent message. */
    readonly scrollToBottom: () => void;
}

const Chat = forwardRef<ChatHandle, ChatProps>((props, ref) => {
    const {
        messages,
        users,
        currentUserId,
        loadOlder,
        hasMore,
        loadingOlder,
        typingUserIds,
        onSend,
        onEdit,
        onDelete,
        onReact,
        onUnreact,
        onRetry,
        onMessageClick,
        readOnly,
        showAvatars = true,
        showDateDividers = true,
        groupConsecutiveMessages = true,
        layout = `rows`,
        availableReactions = DEFAULT_AVAILABLE_REACTIONS,
        maxBodyLength,
        emptyState,
        overscanCount = 6,
        inputPlaceholder,
        locale: localeProp,
        strings: stringsProp,
        emojiPickerStrings,
        renderMessageExtra,
        enableAttachments,
        enableVoice,
        enableEmojiPicker,
        maxAttachmentBytes,
        className,
        style
    } = props;

    // Wire into the library Translation system: bundled English defaults are the
    // base, the active MowsContext locale (undefined when rendered standalone)
    // overrides them, and the per-instance `strings` prop wins last. Mirrors the
    // pattern used by `<Map>` / `<LocationPicker>`.
    const mows = useContext(MowsContext);
    const strings = useMemo(
        () => ({ ...DEFAULT_CHAT_STRINGS, ...mows?.t.chat, ...stringsProp }),
        [mows, stringsProp]
    );
    // Locale for Intl date/time formatting: explicit prop wins, else the active
    // MowsContext language, else `undefined` (the browser default) standalone.
    const locale = localeProp ?? mows?.currentLanguage?.code;
    const [lightbox, setLightbox] = useState<LightboxSource | null>(null);

    const renderRows = useMemo(
        () => buildRenderRows(messages, showDateDividers, groupConsecutiveMessages),
        [messages, showDateDividers, groupConsecutiveMessages]
    );

    // Variable-size virtualization needs a per-row pixel height. We seed
    // it with the row's category default and let the row component
    // upgrade the cached value via `onMeasured` once it has actually
    // rendered (see MessageRow's ResizeObserver). Re-rendering after a
    // measurement update needs `resetAfterIndex` so react-window
    // recomputes offsets for everything below.
    const sizeMapRef = useRef<Map<string, number>>(new Map());
    const listRef = useRef<VariableSizeList | null>(null);
    const composerRef = useRef<ComposerHandle | null>(null);
    const outerScrollRef = useRef<HTMLDivElement | null>(null);
    const isLoadingOlderRef = useRef(false);
    const stickyBottomRef = useRef(true);
    // True while the user is actively scrolling (wheel/touch/pointer), reset
    // shortly after. Late row remeasures must not re-anchor during a gesture.
    const isUserScrollingRef = useRef(false);
    const userScrollResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [stickyBottom, setStickyBottom] = useState(true);
    const [replyTo, setReplyTo] = useState<ChatMessage | undefined>(undefined);
    const [pendingNewCount, setPendingNewCount] = useState(0);
    // Visually-hidden polite announcement of the newest incoming message so
    // screen readers are notified even while the user is scrolled up.
    const [liveAnnouncement, setLiveAnnouncement] = useState(``);
    const lastMessageCountRef = useRef(messages.length);
    const lastLatestIdRef = useRef<string | undefined>(messages[messages.length - 1]?.id);
    // Key of the topmost *message* row on the previous commit — lets a prepend
    // of older messages be detected so the viewport anchor can be preserved. We
    // anchor on the first message (not the first render row) because a pinned
    // top date-divider keeps the same key across a same-day prepend even though
    // every message below it shifts down.
    const prevTopMsgKeyRef = useRef<string | undefined>(undefined);

    const getItemSize = useCallback(
        (index: number): number => {
            const row = renderRows[index];
            if (!row) return DEFAULT_ROW_HEIGHT;
            const cached = sizeMapRef.current.get(rowKeyOf(row));
            if (cached !== undefined) return cached;
            return row.kind === `divider` ? DEFAULT_DIVIDER_HEIGHT : DEFAULT_ROW_HEIGHT;
        },
        [renderRows]
    );

    const setMeasured = useCallback(
        (key: string, height: number) => {
            const current = sizeMapRef.current.get(key);
            if (current === height) return;
            sizeMapRef.current.set(key, height);
            const idx = renderRows.findIndex((r) => rowKeyOf(r) === key);
            if (idx >= 0 && listRef.current) {
                listRef.current.resetAfterIndex(idx);
                // Re-anchor after a row's height settles (e.g. image/video
                // metadata loaded late, growing the row) so the newest message
                // stays visible. Gate on the LIVE scroll position, not the
                // sticky flag: once the user has scrolled up we must not yank
                // them back down (which would also fight manual scrolling while
                // rows are still being measured).
                const outer = outerScrollRef.current;
                if (
                    outer &&
                    // Don't yank a user who is actively scrolling, even if they
                    // are momentarily within the near-bottom band.
                    !isUserScrollingRef.current &&
                    outer.scrollHeight - outer.scrollTop - outer.clientHeight <
                        NEAR_BOTTOM_TRIGGER_PX
                ) {
                    // Raw scrollTop (not scrollToItem, which uses estimated
                    // sizes and lands short with variable-height media rows).
                    outer.scrollTop = outer.scrollHeight;
                }
            }
        },
        [renderRows]
    );

    const scrollToBottom = useCallback(() => {
        if (renderRows.length === 0) return;
        // Prefer the raw scroll position: scrollToItem computes an offset from
        // ESTIMATED row sizes and lands short of the true bottom when rows have
        // not been measured yet (images/videos). Setting scrollTop to the full
        // height pins to the actual bottom; the re-anchor in setMeasured keeps
        // it there as late media heights settle.
        const outer = outerScrollRef.current;
        if (outer) outer.scrollTop = outer.scrollHeight;
        else listRef.current?.scrollToItem(renderRows.length - 1, `end`);
        stickyBottomRef.current = true;
        setStickyBottom(true);
        setPendingNewCount(0);
    }, [renderRows.length]);

    useImperativeHandle(
        ref,
        () => ({
            focus: () => composerRef.current?.focus(),
            scrollToBottom
        }),
        [scrollToBottom]
    );

    // Track whether the latest tail has changed. If we're still pinned to
    // the bottom we stay there; otherwise we accumulate a counter so the
    // "new messages" pill knows how many the user missed.
    useEffect(() => {
        const prevCount = lastMessageCountRef.current;
        const newest = messages[messages.length - 1];
        const newestId = newest?.id;
        const newestChanged = newestId !== lastLatestIdRef.current;
        const grew = messages.length > prevCount;
        lastMessageCountRef.current = messages.length;
        lastLatestIdRef.current = newestId;
        if (!grew && !newestChanged) return;
        // Announce a genuinely new tail message from someone else to screen
        // readers — including while scrolled up. Own sends are not announced
        // (the user knows they sent it).
        if (newestChanged && newest && newest.authorId !== currentUserId) {
            const author = users[newest.authorId]?.name ?? newest.authorId;
            const excerpt =
                newest.body.length > 120 ? `${newest.body.slice(0, 120)}…` : newest.body;
            setLiveAnnouncement(excerpt.length > 0 ? `${author}: ${excerpt}` : author);
        }
        if (stickyBottomRef.current) {
            // Defer the scroll one tick so the VariableSizeList sees the
            // new itemCount before we call scrollToItem. Capture + cancel the
            // frame on cleanup so a quick unmount/re-run doesn't run
            // scrollToBottom on a stale render.
            const raf = requestAnimationFrame(() => scrollToBottom());
            return () => cancelAnimationFrame(raf);
        } else if (grew && newestChanged) {
            // Only tail growth counts toward the "new messages" pill — a prepend
            // of older history grows `length` too but must not inflate the
            // missed-message counter (that would fire on every back-page load).
            const added = messages.length - prevCount;
            setPendingNewCount((c) => c + Math.max(1, added));
        }
        return undefined;
    }, [messages, scrollToBottom, currentUserId, users]);

    // Preserve the reading anchor when older messages are prepended. react-window
    // absolutely-positions rows, so browser overflow-anchoring can't help: when
    // the consumer prepends N older rows the previous top row shifts down while
    // `scrollTop` stays numerically unchanged, jumping the viewport to older
    // content and (because scrollTop is still ≤ NEAR_TOP) chain-loading the rest
    // of the history. Detect the prepend by the previous top row's key resurfacing
    // at index > 0 and add the estimated height of the newly-inserted leading
    // rows back onto scrollTop in the same frame, which also re-arms the loader
    // (scrollTop is pushed back past NEAR_TOP_TRIGGER_PX).
    useLayoutEffect(() => {
        const firstMsg = renderRows.find((r) => r.kind === `message`);
        const newTopMsgKey = firstMsg ? rowKeyOf(firstMsg) : undefined;
        const prevTopMsgKey = prevTopMsgKeyRef.current;
        prevTopMsgKeyRef.current = newTopMsgKey;
        if (prevTopMsgKey === undefined || prevTopMsgKey === newTopMsgKey) return;
        // The previous top message resurfacing at a higher index means older
        // rows were prepended above it (a divider may sit above it too).
        const anchorIdx = renderRows.findIndex((r) => rowKeyOf(r) === prevTopMsgKey);
        if (anchorIdx <= 0) return; // not a prepend (message removed / list replaced)
        const outer = outerScrollRef.current;
        if (!outer) return;
        let addedHeight = 0;
        for (let i = 0; i < anchorIdx; i++) addedHeight += getItemSize(i);
        if (addedHeight > 0) outer.scrollTop += addedHeight;
    }, [renderRows, getItemSize]);

    // Load one older page if allowed and not already in flight. Triggered from
    // BOTH the top-of-list render (onItemsRendered) and continuously while
    // scrolling near the top (onScroll) so long back-paging keeps loading —
    // onItemsRendered alone stops firing once the rendered range is stable. The
    // `await` only blocks if the consumer returns a Promise; then the latch
    // sequences pages so each load uses the freshly-prepended oldest cursor.
    const maybeLoadOlder = useCallback(async () => {
        if (!loadOlder) return;
        if (hasMore === false) return;
        if (loadingOlder || isLoadingOlderRef.current) return;
        const outer = outerScrollRef.current;
        if (outer && outer.scrollTop > NEAR_TOP_TRIGGER_PX) return;
        isLoadingOlderRef.current = true;
        try {
            await loadOlder();
        } finally {
            isLoadingOlderRef.current = false;
        }
    }, [hasMore, loadOlder, loadingOlder]);

    const handleScroll = useCallback(() => {
        const outer = outerScrollRef.current;
        if (!outer) return;
        const distanceFromBottom = outer.scrollHeight - outer.scrollTop - outer.clientHeight;
        const atBottom = distanceFromBottom < NEAR_BOTTOM_TRIGGER_PX;
        if (atBottom !== stickyBottomRef.current) {
            stickyBottomRef.current = atBottom;
            setStickyBottom(atBottom);
            if (atBottom) setPendingNewCount(0);
        }
        // Keep loading older pages while the user scrolls up (not pinned to the
        // bottom) near the top — reliable trigger even when onItemsRendered
        // goes quiet on a stable range.
        if (!stickyBottomRef.current && outer.scrollTop <= NEAR_TOP_TRIGGER_PX) {
            void maybeLoadOlder();
        }
    }, [maybeLoadOlder]);

    const handleItemsRendered = useCallback(
        (info: ListOnItemsRenderedProps) => {
            if (info.visibleStartIndex > 3) return;
            void maybeLoadOlder();
        },
        [maybeLoadOlder]
    );

    const handleSend = useCallback(
        async (input: ChatSendInput) => {
            if (!onSend) return;
            await onSend(input);
            setReplyTo(undefined);
            // The caller is expected to push the new message into
            // `messages`; the auto-scroll effect above takes care of
            // pinning the viewport. We also pre-emptively re-enable
            // sticky-bottom so a user who hits Send from above the
            // fold jumps to their own message.
            stickyBottomRef.current = true;
            setStickyBottom(true);
        },
        [onSend]
    );

    const typingUsers: ReadonlyArray<ChatUser> = useMemo(() => {
        return (typingUserIds ?? [])
            .filter((id) => id !== currentUserId)
            .map((id) => users[id])
            .filter((u): u is ChatUser => u !== undefined);
    }, [currentUserId, typingUserIds, users]);

    const isEmpty = messages.length === 0;

    // Attach passive gesture listeners to the scroll container so `setMeasured`
    // can tell an in-progress user scroll from a programmatic position. Re-runs
    // when the list mounts/unmounts (empty ↔ non-empty) so the node exists.
    useEffect(() => {
        const outer = outerScrollRef.current;
        if (!outer) return undefined;
        const markScrolling = () => {
            isUserScrollingRef.current = true;
            if (userScrollResetRef.current !== null) clearTimeout(userScrollResetRef.current);
            userScrollResetRef.current = setTimeout(() => {
                isUserScrollingRef.current = false;
                userScrollResetRef.current = null;
            }, 150);
        };
        const opts = { passive: true } as const;
        outer.addEventListener(`wheel`, markScrolling, opts);
        outer.addEventListener(`touchmove`, markScrolling, opts);
        outer.addEventListener(`pointerdown`, markScrolling, opts);
        return () => {
            outer.removeEventListener(`wheel`, markScrolling);
            outer.removeEventListener(`touchmove`, markScrolling);
            outer.removeEventListener(`pointerdown`, markScrolling);
            if (userScrollResetRef.current !== null) clearTimeout(userScrollResetRef.current);
        };
    }, [isEmpty]);

    // O(1) reply-target lookup instead of an O(n) `messages.find` per rendered
    // row.
    const messageById = useMemo(() => {
        const map = new Map<string, ChatMessage>();
        for (const message of messages) map.set(message.id, message);
        return map;
    }, [messages]);

    // Stable itemKey so VariableSizeList's PureComponent shouldComponentUpdate
    // is not defeated by a fresh inline arrow on every Chat render.
    const itemKey = useCallback((index: number) => rowKeyOf(renderRows[index]!), [renderRows]);

    // All per-render row inputs funnelled through `itemData`. The row element
    // TYPE (`Row`, module-level) stays identity-stable, so react-window never
    // unmounts+remounts rows on a `messages` update — preserving in-flight edit
    // drafts / open popovers and avoiding media-DOM teardown while streaming.
    const itemData = useMemo<RowData>(
        () => ({
            renderRows,
            users,
            currentUserId,
            messageById,
            strings,
            locale,
            emojiPickerStrings,
            showAvatars,
            layout,
            readOnly,
            availableReactions,
            onReact,
            onUnreact,
            onReplyClick: onSend ? setReplyTo : undefined,
            onEdit,
            onDelete,
            onRetry,
            onMessageClick,
            onOpenMedia: setLightbox,
            renderMessageExtra,
            setMeasured
        }),
        [
            renderRows,
            users,
            currentUserId,
            messageById,
            strings,
            locale,
            emojiPickerStrings,
            showAvatars,
            layout,
            readOnly,
            availableReactions,
            onReact,
            onUnreact,
            onSend,
            onEdit,
            onDelete,
            onRetry,
            onMessageClick,
            renderMessageExtra,
            setMeasured
        ]
    );

    return (
        <div
            data-testid={`chat`}
            className={cn(
                `Chat bg-card text-card-foreground relative flex h-full w-full flex-col overflow-hidden rounded-md border`,
                className
            )}
            style={style}
        >
            <div className={`relative flex-1 overflow-hidden`}>
                {isEmpty ? (
                    <div
                        data-testid={`chat-empty`}
                        className={`text-muted-foreground flex h-full w-full flex-col items-center justify-center gap-1 p-6 text-center`}
                    >
                        {emptyState ?? (
                            <>
                                <div className={`text-foreground text-sm font-semibold`}>
                                    {strings.emptyTitle}
                                </div>
                                <div className={`text-xs`}>{strings.emptyDescription}</div>
                            </>
                        )}
                    </div>
                ) : (
                    <AutoSizer>
                        {({ height, width }) => (
                            <VariableSizeList
                                ref={listRef}
                                outerRef={outerScrollRef}
                                height={height}
                                width={width}
                                itemCount={renderRows.length}
                                itemSize={getItemSize}
                                overscanCount={overscanCount}
                                onScroll={handleScroll}
                                onItemsRendered={handleItemsRendered}
                                itemKey={itemKey}
                                itemData={itemData}
                                innerElementType={ListInner}
                            >
                                {Row}
                            </VariableSizeList>
                        )}
                    </AutoSizer>
                )}
                {(hasMore || loadingOlder) && !isEmpty && (
                    <div
                        data-testid={`chat-older-banner`}
                        className={`pointer-events-none absolute inset-x-0 top-0 flex justify-center pt-1`}
                    >
                        <div
                            className={`bg-background/90 text-muted-foreground flex items-center gap-2 rounded-full border px-3 py-1 text-xs shadow-sm`}
                        >
                            {loadingOlder ? (
                                <>
                                    <Loader2 className={`h-3 w-3 animate-spin`} aria-hidden />
                                    {strings.loadingOlder}
                                </>
                            ) : (
                                strings.noMore
                            )}
                        </div>
                    </div>
                )}
                {!stickyBottom && pendingNewCount > 0 && (
                    <Button
                        data-testid={`chat-jump-to-latest`}
                        variant={`default`}
                        size={`sm`}
                        className={`absolute right-4 bottom-3 shadow-md`}
                        onClick={scrollToBottom}
                    >
                        <ArrowDown />
                        {pendingNewCount > 1
                            ? strings.newMessagesMany.replace(`{count}`, String(pendingNewCount))
                            : strings.newMessages}
                    </Button>
                )}
            </div>

            {/* Polite live region announcing new incoming messages to assistive
                tech, even while the user is scrolled up. */}
            <div className={`sr-only`} role={`log`} aria-live={`polite`} aria-atomic={`false`}>
                {liveAnnouncement}
            </div>

            <TypingIndicator
                users={typingUsers}
                strings={{
                    typingOne: strings.typingOne,
                    typingTwo: strings.typingTwo,
                    typingMany: strings.typingMany
                }}
            />

            {!readOnly && onSend && (
                <Composer
                    ref={composerRef}
                    strings={strings}
                    emojiPickerStrings={emojiPickerStrings}
                    placeholder={inputPlaceholder}
                    maxBodyLength={maxBodyLength}
                    replyTo={replyTo}
                    replyAuthor={replyTo ? users[replyTo.authorId] : undefined}
                    onCancelReply={() => setReplyTo(undefined)}
                    onSend={handleSend}
                    enableAttachments={enableAttachments}
                    enableVoice={enableVoice}
                    enableEmojiPicker={enableEmojiPicker}
                    maxAttachmentBytes={maxAttachmentBytes}
                />
            )}

            <MediaLightbox
                source={lightbox}
                onClose={() => setLightbox(null)}
                closeLabel={strings.closePreview}
                downloadLabel={strings.downloadOriginal}
            />
        </div>
    );
});

Chat.displayName = `Chat`;

export default Chat;
