import {
    AlertCircle,
    CornerDownRight,
    Download,
    FileText,
    Loader2,
    MoreHorizontal,
    Pencil,
    Play,
    Reply,
    SmilePlus,
    Trash2
} from "lucide-react";
import {
    forwardRef,
    lazy,
    memo,
    Suspense,
    useCallback,
    useEffect,
    useRef,
    useState,
    type ChangeEvent,
    type KeyboardEvent,
    type MouseEvent,
    type ReactNode
} from "react";
import { cn } from "@/lib/utils";
import type { EmojiPickerStrings } from "../../input/emojiPicker/types";
import Avatar from "../../identity/avatar/Avatar";
import { Button } from "../../ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from "../../ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import { Textarea } from "../../ui/textarea";
import { resolveAttachmentKind, type LightboxSource } from "./media";
import {
    DEFAULT_AVAILABLE_REACTIONS,
    type ChatAttachment,
    type ChatLayout,
    type ChatMessage,
    type ChatStrings,
    type ChatUser
} from "./types";

// Voice playback pulls a procedural-waveform player — lazy so the base Chat
// bundle stays lean for text-only consumers; it only loads when a voice
// attachment actually renders.
const LazyAudioPlayer = lazy(() => import(`../../files/audioPlayer/AudioPlayer`));

// The emoji picker eagerly pulls the ~159 KB emoji dataset. Load it lazily so
// text-only chats never pay for it: the module (and its data) is fetched only
// when a user actually opens the reaction picker. Mirrors the Composer's own
// lazy picker so no consumer bundles the dataset via a static import.
const LazyEmojiPicker = lazy(() => import(`../../input/emojiPicker/EmojiPicker`));

interface MessageRowProps {
    readonly index: number;
    readonly message: ChatMessage;
    readonly author?: ChatUser;
    readonly currentUserId: string;
    readonly replyTo?: ChatMessage;
    readonly replyAuthor?: ChatUser;
    /** When true, hide avatar + author header (grouped with the previous row). */
    readonly grouped: boolean;
    readonly showAvatar: boolean;
    /** `rows` (full-width list) or `bubbles` (Signal-style left/right bubbles). */
    readonly layout: ChatLayout;
    readonly strings: ChatStrings;
    /** BCP-47 locale for timestamp formatting; browser default when unset. */
    readonly locale?: string;
    /** Localisation overrides forwarded to the embedded reaction EmojiPicker. */
    readonly emojiPickerStrings?: Partial<EmojiPickerStrings>;
    readonly readOnly?: boolean;
    readonly availableReactions: ReadonlyArray<string>;
    readonly onReact?: (messageId: string, emoji: string) => void | Promise<void>;
    readonly onUnreact?: (messageId: string, emoji: string) => void | Promise<void>;
    readonly onReplyClick?: (message: ChatMessage) => void;
    readonly onEdit?: (messageId: string, body: string) => void | Promise<void>;
    readonly onDelete?: (messageId: string) => void | Promise<void>;
    readonly onRetry?: (messageId: string) => void | Promise<void>;
    readonly onClick?: (message: ChatMessage) => void;
    /** Open an image/video attachment in the chat-level lightbox. */
    readonly onOpenMedia?: (source: LightboxSource) => void;
    /** Render extra content (e.g. a metadata-driven card) under the body. */
    readonly renderMessageExtra?: (message: ChatMessage) => ReactNode;
    readonly readByLabel: string;
    readonly onMeasured: (index: number, height: number) => void;
}

// Locale-aware clock time (honours the user's 12h/24h hour-cycle preference)
// instead of a hardcoded 24h HH:MM, so en-US shows "2:30 PM" and de "14:30".
const formatTime = (epochMs: number, locale?: string): string =>
    new Intl.DateTimeFormat(locale, { hour: `numeric`, minute: `numeric` }).format(
        new Date(epochMs)
    );

// Pull every reaction's count + whether the current user is in it. Sorting
// by count keeps the most-used reaction first; ties fall back to emoji order
// so the strip stays stable across renders.
const summariseReactions = (
    message: ChatMessage,
    currentUserId: string
): ReadonlyArray<{ readonly emoji: string; readonly count: number; readonly byMe: boolean }> => {
    const reactions = message.reactions ?? [];
    return reactions
        .filter((r) => r.userIds.length > 0)
        .map((r) => ({
            emoji: r.emoji,
            count: r.userIds.length,
            byMe: r.userIds.includes(currentUserId)
        }))
        .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.emoji.localeCompare(b.emoji)));
};

const MessageRow = forwardRef<HTMLDivElement, MessageRowProps>((props, forwardedRef) => {
    const {
        index,
        message,
        author,
        currentUserId,
        replyTo,
        replyAuthor,
        grouped,
        showAvatar,
        layout,
        strings,
        locale,
        emojiPickerStrings,
        readOnly,
        availableReactions,
        onReact,
        onUnreact,
        onReplyClick,
        onEdit,
        onDelete,
        onRetry,
        onClick,
        onOpenMedia,
        renderMessageExtra,
        readByLabel,
        onMeasured
    } = props;

    const isMine = message.authorId === currentUserId;
    const bubbles = layout === `bubbles`;
    const innerRef = useRef<HTMLDivElement | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editValue, setEditValue] = useState(message.body);
    const [reactionPopoverOpen, setReactionPopoverOpen] = useState(false);

    // The virtualizer needs a precise row height to lay out the next item;
    // we report whatever the row actually measures (including any inline
    // edit affordance, reaction strip, attachments) via a ResizeObserver.
    // The cache that lives on the parent uses (index → height); flushing
    // it on every change keeps subsequent rows aligned even when content
    // grows after the initial paint.
    useEffect(() => {
        const node = innerRef.current;
        if (!node) return;
        const report = () => {
            const h = node.getBoundingClientRect().height;
            if (h > 0) onMeasured(index, h);
        };
        report();
        const ro = new ResizeObserver(report);
        ro.observe(node);
        return () => ro.disconnect();
    }, [index, onMeasured, message]);

    const setRefs = useCallback(
        (node: HTMLDivElement | null) => {
            innerRef.current = node;
            if (typeof forwardedRef === `function`) {
                forwardedRef(node);
            } else if (forwardedRef) {
                forwardedRef.current = node;
            }
        },
        [forwardedRef]
    );

    const reactions = summariseReactions(message, currentUserId);

    const handleEditSubmit = useCallback(() => {
        const next = editValue.trim();
        if (next.length === 0 || next === message.body) {
            setIsEditing(false);
            setEditValue(message.body);
            return;
        }
        onEdit?.(message.id, next);
        setIsEditing(false);
    }, [editValue, message.body, message.id, onEdit]);

    const handleEditKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === `Escape`) {
            e.preventDefault();
            setIsEditing(false);
            setEditValue(message.body);
            return;
        }
        // Guard against IME composition: for CJK users, Enter confirms a
        // conversion candidate — it must not commit the half-composed edit
        // (mirrors the Composer's own `isComposing` guard).
        if (e.key === `Enter` && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            handleEditSubmit();
        }
    };

    const handleReactionToggle = (emoji: string) => {
        const summary = reactions.find((r) => r.emoji === emoji);
        if (summary?.byMe) {
            onUnreact?.(message.id, emoji);
        } else {
            onReact?.(message.id, emoji);
        }
    };

    const handlePickReaction = (emoji: string) => {
        handleReactionToggle(emoji);
        setReactionPopoverOpen(false);
    };

    const handleClick = (e: MouseEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest(`[data-chat-action]`)) return;
        onClick?.(message);
    };

    // Keyboard path for the (optionally) clickable row: Enter / Space activate
    // the same `onClick` the pointer path uses. Interactive descendants (action
    // buttons, the edit textarea, attachment links) keep their own key handling,
    // so we bail when the event originates inside one.
    const handleRowKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== `Enter` && e.key !== ` `) return;
        const target = e.target as HTMLElement;
        if (target.closest(`[data-chat-action], button, a, input, textarea, [role="menu"]`)) {
            return;
        }
        e.preventDefault();
        onClick?.(message);
    };

    // Rich attachment rendering by kind: images/videos render inline and open
    // the chat-level lightbox on click (plain pointer cursor, no zoom cursor);
    // voice renders a compact audio player + the (async) transcript; everything
    // else is a downloadable file chip.
    const renderAttachment = (att: ChatAttachment): ReactNode => {
        const kind = resolveAttachmentKind(att);
        if (kind === `image`) {
            return (
                <Button
                    key={att.id}
                    type={`button`}
                    variant={`ghost`}
                    data-chat-action={`attachment-image`}
                    aria-label={strings.openPreview}
                    onClick={() =>
                        onOpenMedia?.({
                            kind: `image`,
                            src: att.url,
                            downloadHref: att.url,
                            name: att.name
                        })
                    }
                    className={`focus-visible:ring-primary block h-auto w-fit max-w-full overflow-hidden rounded-md border bg-transparent p-0 leading-none hover:bg-transparent focus-visible:ring-2 focus-visible:outline-none`}
                >
                    <img
                        src={att.thumbnailUrl ?? att.url}
                        alt={att.name}
                        loading={`lazy`}
                        className={`max-h-60 max-w-[min(20rem,100%)] object-cover`}
                    />
                </Button>
            );
        }
        if (kind === `video`) {
            return (
                <Button
                    key={att.id}
                    type={`button`}
                    variant={`ghost`}
                    data-chat-action={`attachment-video`}
                    aria-label={strings.openPreview}
                    onClick={() =>
                        onOpenMedia?.({
                            kind: `video`,
                            src: att.url,
                            downloadHref: att.url,
                            name: att.name
                        })
                    }
                    className={`focus-visible:ring-primary relative block h-auto w-fit max-w-full overflow-hidden rounded-md border bg-transparent p-0 hover:bg-transparent [&_svg]:size-5 focus-visible:ring-2 focus-visible:outline-none`}
                >
                    <video
                        src={att.url}
                        preload={`metadata`}
                        poster={att.thumbnailUrl}
                        className={`max-h-60 max-w-[min(20rem,100%)]`}
                    />
                    <span
                        className={`pointer-events-none absolute inset-0 flex items-center justify-center`}
                    >
                        <span
                            className={`grid size-11 place-items-center rounded-full bg-black/55 text-white`}
                        >
                            <Play className={`size-5`} aria-hidden />
                        </span>
                    </span>
                </Button>
            );
        }
        if (kind === `voice`) {
            const status = att.transcriptStatus;
            return (
                <div key={att.id} className={`flex max-w-sm flex-col gap-1`}>
                    <Suspense
                        fallback={
                            <div className={`bg-muted/60 h-12 w-56 animate-pulse rounded-md`} />
                        }
                    >
                        <LazyAudioPlayer
                            src={att.url}
                            variant={`bar`}
                            preload={`metadata`}
                            downloadName={att.name || undefined}
                        />
                    </Suspense>
                    {status === `pending` && (
                        <span className={`text-muted-foreground text-xs`}>
                            {strings.transcribing}
                        </span>
                    )}
                    {status === `done` && att.transcript && (
                        <span data-testid={`chat-transcript`} className={`text-xs italic`}>
                            „{att.transcript}“
                        </span>
                    )}
                    {status === `failed` && (
                        <span className={`text-muted-foreground text-xs`}>
                            {strings.transcriptUnavailable}
                        </span>
                    )}
                </div>
            );
        }
        return (
            <a
                key={att.id}
                href={att.url}
                target={`_blank`}
                rel={`noreferrer`}
                download={att.name || undefined}
                data-chat-action={`attachment`}
                className={`border-border bg-muted/60 hover:bg-muted flex w-fit max-w-full items-center gap-2 rounded-md border px-2.5 py-2 text-xs`}
            >
                <FileText className={`h-4 w-4 shrink-0`} aria-hidden />
                <span className={`min-w-0 truncate`}>{att.name}</span>
                <Download className={`h-3.5 w-3.5 shrink-0 opacity-70`} aria-hidden />
            </a>
        );
    };

    // ---- Shared content blocks (identical in both layouts) ----
    const replyPreview = replyTo ? (
        <div
            className={cn(
                `my-1 flex max-w-md items-start gap-1 rounded-sm border-s-2 px-2 py-1 text-xs`,
                bubbles
                    ? isMine
                        ? `border-primary-foreground/40 bg-primary-foreground/10 text-primary-foreground/85`
                        : `border-foreground/30 bg-foreground/5 text-foreground/80`
                    : `border-primary/40 bg-muted/40 text-muted-foreground`
            )}
        >
            <CornerDownRight className={`mt-0.5 h-3 w-3 shrink-0`} aria-hidden />
            <div className={`min-w-0`}>
                <div className={cn(`font-medium`, !bubbles && `text-foreground/70`)}>
                    {replyAuthor?.name ?? replyTo.authorId}
                </div>
                <div className={`truncate`}>{replyTo.body}</div>
            </div>
        </div>
    ) : null;

    const editBlock = (
        <div className={`mt-1 flex w-full flex-col gap-2`}>
            <Textarea
                data-chat-action={`edit-textarea`}
                value={editValue}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setEditValue(e.target.value)}
                onKeyDown={handleEditKeyDown}
                autoFocus
                className={`min-h-[60px] text-sm`}
            />
            <div className={`flex justify-end gap-2`}>
                <Button
                    data-chat-action={`cancel-edit`}
                    size={`sm`}
                    variant={`outline`}
                    onClick={() => {
                        setIsEditing(false);
                        setEditValue(message.body);
                    }}
                >
                    {strings.cancel}
                </Button>
                <Button data-chat-action={`save-edit`} size={`sm`} onClick={handleEditSubmit}>
                    {strings.save}
                </Button>
            </div>
        </div>
    );

    const attachmentsBlock =
        message.attachments && message.attachments.length > 0 ? (
            <div
                aria-label={strings.attachmentsLabel}
                className={`mt-1 flex flex-col items-start gap-2`}
            >
                {message.attachments.map(renderAttachment)}
            </div>
        ) : null;

    const extraBlock = renderMessageExtra?.(message);

    const reactionsList =
        reactions.length > 0 ? (
            // w-fit only in bubbles (align to the bubble side); in the rows
            // layout it stays unconstrained as before, to avoid silently
            // changing the look.
            <ul className={cn(`mt-1 flex flex-wrap gap-1`, bubbles && `w-fit`)}>
                {reactions.map((r) => (
                    <li key={r.emoji}>
                        <Button
                            type={`button`}
                            variant={`ghost`}
                            data-chat-action={`reaction-toggle`}
                            data-emoji={r.emoji}
                            data-by-me={r.byMe ? `true` : undefined}
                            onClick={() => handleReactionToggle(r.emoji)}
                            disabled={readOnly}
                            className={cn(
                                `h-auto gap-1 rounded-full border px-2 py-0.5 text-xs font-normal`,
                                r.byMe
                                    ? `border-primary/60 bg-primary/15 text-primary hover:bg-primary/15 hover:text-primary`
                                    : `border-border bg-muted/60 text-foreground hover:bg-muted hover:text-foreground`
                            )}
                        >
                            <span aria-hidden>{r.emoji}</span>
                            <span className={`tabular-nums`}>{r.count}</span>
                        </Button>
                    </li>
                ))}
            </ul>
        ) : null;

    // The three hover affordances (react / reply / more) — shared by both
    // layouts, only the positioning wrapper differs.
    const actionButtons = (
        <>
            <Popover open={reactionPopoverOpen} onOpenChange={setReactionPopoverOpen}>
                <PopoverTrigger asChild>
                    <Button
                        size={`icon-xs`}
                        variant={`ghost`}
                        data-chat-action={`open-reactions`}
                        aria-label={strings.react}
                        title={strings.react}
                    >
                        <SmilePlus />
                    </Button>
                </PopoverTrigger>
                <PopoverContent
                    align={`end`}
                    className={`w-auto overflow-hidden p-0`}
                    data-chat-action={`reactions-popover`}
                >
                    {(availableReactions ?? DEFAULT_AVAILABLE_REACTIONS).length > 0 && (
                        <div
                            data-chat-action={`quick-reactions`}
                            className={`flex gap-0.5 border-b bg-card p-1`}
                        >
                            {(availableReactions ?? DEFAULT_AVAILABLE_REACTIONS).map((emoji) => (
                                <Button
                                    key={emoji}
                                    type={`button`}
                                    variant={`ghost`}
                                    size={`icon-sm`}
                                    data-chat-action={`pick-reaction`}
                                    data-emoji={emoji}
                                    onClick={() => handlePickReaction(emoji)}
                                    className={`text-base`}
                                >
                                    {emoji}
                                </Button>
                            ))}
                        </div>
                    )}
                    <Suspense
                        fallback={
                            <div className={`bg-muted/40 h-80 w-72 animate-pulse rounded-md`} />
                        }
                    >
                        <LazyEmojiPicker
                            onSelect={(emoji) => {
                                handlePickReaction(emoji);
                            }}
                            strings={emojiPickerStrings}
                            height={320}
                            className={`border-0 shadow-none`}
                        />
                    </Suspense>
                </PopoverContent>
            </Popover>
            {onReplyClick && (
                <Button
                    size={`icon-xs`}
                    variant={`ghost`}
                    data-chat-action={`reply`}
                    aria-label={strings.reply}
                    title={strings.reply}
                    onClick={() => onReplyClick(message)}
                >
                    <Reply />
                </Button>
            )}
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        size={`icon-xs`}
                        variant={`ghost`}
                        data-chat-action={`more`}
                        aria-label={strings.moreActions}
                        title={strings.moreActions}
                    >
                        <MoreHorizontal />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align={`end`}>
                    {isMine && onEdit && (
                        <DropdownMenuItem
                            data-chat-action={`menu-edit`}
                            onSelect={() => setIsEditing(true)}
                        >
                            <Pencil /> {strings.edit}
                        </DropdownMenuItem>
                    )}
                    {onReplyClick && (
                        <DropdownMenuItem
                            data-chat-action={`menu-reply`}
                            onSelect={() => onReplyClick(message)}
                        >
                            <Reply /> {strings.reply}
                        </DropdownMenuItem>
                    )}
                    {isMine && onDelete && (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                data-chat-action={`menu-delete`}
                                className={`text-destructive focus:text-destructive`}
                                onSelect={() => onDelete(message.id)}
                            >
                                <Trash2 /> {strings.delete}
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
        </>
    );

    // ---- Signal/Messenger-style bubbles: own messages right, others left ----
    if (bubbles) {
        return (
            <div
                ref={setRefs}
                role={`listitem`}
                data-testid={`chat-message`}
                data-message-id={message.id}
                data-author-id={message.authorId}
                data-pending={message.pending ? `true` : undefined}
                data-failed={message.failed ? `true` : undefined}
                data-mine={isMine ? `true` : undefined}
                data-grouped={grouped ? `true` : undefined}
                onClick={onClick ? handleClick : undefined}
                onKeyDown={onClick ? handleRowKeyDown : undefined}
                tabIndex={onClick ? 0 : undefined}
                className={cn(
                    `group/message flex w-full px-4`,
                    grouped ? `pt-0.5 pb-0.5` : `pt-3 pb-1`,
                    isMine ? `justify-end` : `justify-start`,
                    onClick &&
                        `focus-visible:ring-primary cursor-pointer rounded-sm focus-visible:ring-2 focus-visible:outline-none`
                )}
            >
                {showAvatar && !isMine && (
                    <div className={`me-2 w-8 shrink-0 self-end`}>
                        {!grouped && (
                            <Avatar displayName={author?.name ?? `?`} className={`h-8 w-8`} />
                        )}
                    </div>
                )}
                <div
                    // max-w-[78%]: Signal style — slightly wider than WhatsApp
                    // (~70%), so bubbles sit well in the narrower two-column app.
                    className={cn(
                        `flex min-w-0 max-w-[78%] flex-col`,
                        isMine ? `items-end` : `items-start`
                    )}
                >
                    {!grouped && !isMine && (
                        <span className={`text-muted-foreground mb-0.5 px-1 text-xs font-medium`}>
                            {author?.name ?? message.authorId}
                        </span>
                    )}
                    {isEditing ? (
                        editBlock
                    ) : (
                        <div
                            className={cn(
                                `group/bubble relative w-fit max-w-full rounded-2xl px-3 py-2 text-sm shadow-sm`,
                                isMine
                                    ? `bg-primary text-primary-foreground rounded-br-sm`
                                    : `bg-muted text-foreground rounded-bl-sm`,
                                message.pending && `opacity-70`,
                                message.failed && `ring-destructive ring-1`
                            )}
                        >
                            {replyPreview}
                            {message.body.length > 0 && (
                                <div className={`whitespace-pre-wrap break-words`}>
                                    {message.body}
                                </div>
                            )}
                            {attachmentsBlock}
                            {extraBlock}
                            {/* Meta line: time (+ edited / pending) at the bubble's
                                bottom-right, Signal-style. */}
                            <div
                                className={cn(
                                    `mt-1 flex items-center justify-end gap-1 text-[10px] leading-none`,
                                    isMine ? `text-primary-foreground/70` : `text-muted-foreground`
                                )}
                            >
                                {message.pending && (
                                    <Loader2 className={`h-2.5 w-2.5 animate-spin`} aria-hidden />
                                )}
                                {message.editedAt !== undefined && (
                                    <span className={`italic`}>{strings.editedLabel}</span>
                                )}
                                <span className={`tabular-nums`}>
                                    {formatTime(message.createdAt, locale)}
                                </span>
                            </div>

                            {!readOnly && (
                                <div
                                    className={cn(
                                        // `text-foreground` explicitly: the toolbar lives INSIDE the
                                        // bubble, which sets `text-primary-foreground` for own messages —
                                        // without the reset the icons (inheriting the bubble colour) would
                                        // match the toolbar's `bg-background` and become invisible.
                                        `text-foreground pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center gap-1 rounded-md border bg-background p-0.5 opacity-0 shadow-sm transition-opacity group-hover/message:pointer-events-auto group-hover/message:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100`,
                                        isMine ? `end-full me-1` : `start-full ms-1`
                                    )}
                                    data-chat-action={`row-actions`}
                                >
                                    {actionButtons}
                                </div>
                            )}
                        </div>
                    )}

                    {message.failed && (
                        <Button
                            type={`button`}
                            variant={`link`}
                            data-chat-action={`retry`}
                            onClick={() => onRetry?.(message.id)}
                            className={`text-destructive mt-1 h-auto justify-start gap-1 p-0 text-xs [&_svg]:size-3`}
                        >
                            <AlertCircle aria-hidden /> {strings.sendFailed}
                        </Button>
                    )}

                    {reactionsList}

                    {message.readBy && message.readBy.length > 0 && !grouped && (
                        <div className={`text-muted-foreground mt-0.5 text-[10px]`}>
                            {readByLabel.replace(`{count}`, String(message.readBy.length))}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // ---- Default `rows` layout (Slack/Discord-style full-width list) ----
    return (
        <div
            ref={setRefs}
            role={`listitem`}
            data-testid={`chat-message`}
            data-message-id={message.id}
            data-author-id={message.authorId}
            data-pending={message.pending ? `true` : undefined}
            data-failed={message.failed ? `true` : undefined}
            data-mine={isMine ? `true` : undefined}
            data-grouped={grouped ? `true` : undefined}
            onClick={onClick ? handleClick : undefined}
            onKeyDown={onClick ? handleRowKeyDown : undefined}
            tabIndex={onClick ? 0 : undefined}
            className={cn(
                `group/message relative flex w-full gap-3 px-4`,
                grouped ? `pt-0.5 pb-0.5` : `pt-3 pb-1`,
                message.failed && `bg-destructive/5`,
                onClick &&
                    `focus-visible:ring-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none`
            )}
        >
            {showAvatar && (
                <div className={`w-9 shrink-0`}>
                    {!grouped && <Avatar displayName={author?.name ?? `?`} className={`h-8 w-8`} />}
                </div>
            )}
            <div className={`flex min-w-0 flex-1 flex-col`}>
                {!grouped && (
                    <div className={`flex items-baseline gap-2`}>
                        <span className={`text-sm font-semibold`}>
                            {author?.name ?? message.authorId}
                        </span>
                        <span className={`text-muted-foreground text-xs`}>
                            {formatTime(message.createdAt, locale)}
                        </span>
                        {message.editedAt !== undefined && (
                            <span className={`text-muted-foreground text-xs italic`}>
                                ({strings.editedLabel})
                            </span>
                        )}
                    </div>
                )}

                {replyPreview}

                {isEditing ? (
                    editBlock
                ) : (
                    <div
                        className={cn(
                            `text-sm whitespace-pre-wrap break-words`,
                            message.pending && `opacity-60`
                        )}
                    >
                        {message.body}
                    </div>
                )}

                {attachmentsBlock}

                {extraBlock}

                {reactionsList}

                {message.readBy && message.readBy.length > 0 && !grouped && (
                    <div className={`text-muted-foreground mt-0.5 text-[10px]`}>
                        {readByLabel}: {message.readBy.length}
                    </div>
                )}

                {message.pending && (
                    <div className={`text-muted-foreground mt-1 flex items-center gap-1 text-xs`}>
                        <Loader2 className={`h-3 w-3 animate-spin`} aria-hidden />
                    </div>
                )}
                {message.failed && (
                    <Button
                        type={`button`}
                        variant={`link`}
                        data-chat-action={`retry`}
                        onClick={() => onRetry?.(message.id)}
                        className={`text-destructive mt-1 h-auto justify-start gap-1 p-0 text-xs [&_svg]:size-3`}
                    >
                        <AlertCircle aria-hidden /> {strings.sendFailed}
                    </Button>
                )}
            </div>

            {!readOnly && !isEditing && (
                <div
                    className={cn(
                        `pointer-events-none absolute top-1 end-3 flex translate-y-0 items-center gap-1 rounded-md border bg-background p-0.5 opacity-0 shadow-sm transition-opacity group-hover/message:pointer-events-auto group-hover/message:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100`
                    )}
                    data-chat-action={`row-actions`}
                >
                    {actionButtons}
                </div>
            )}
        </div>
    );
});

MessageRow.displayName = `MessageRow`;

// Memoised so a `messages` update that only touches the tail (streaming, a new
// arrival, a read receipt) re-renders just the rows whose props actually
// changed rather than every visible row. Combined with the identity-stable row
// element type in Chat (module-level `Row` + `itemData`), this keeps in-flight
// edit drafts and open popovers alive across updates.
export default memo(MessageRow);
