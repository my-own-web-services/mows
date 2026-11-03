import {
    AlertCircle,
    CornerDownRight,
    Download,
    FileText,
    Info,
    Loader2,
    CheckSquare,
    Copy,
    MoreHorizontal,
    Phone,
    Pencil,
    Play,
    Reply,
    SmilePlus,
    Trash2,
    Video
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
    /** Mehrfachauswahl beginnen (Menüeintrag „Auswählen"). */
    readonly onSelectClick?: (message: ChatMessage) => void;
    /** Angaben zur Nachricht anzeigen (Menüeintrag „Info"). */
    readonly onInfoClick?: (message: ChatMessage) => void;
    /** Im Auswahlmodus: ist diese Nachricht ausgewählt? `undefined` = kein
     *  Auswahlmodus. */
    readonly ausgewaehlt?: boolean;
    /** Auswahl dieser Nachricht umschalten (nur im Auswahlmodus gesetzt). */
    readonly onAuswahlUmschalten?: () => void;
    /** Zur Ursprungsnachricht springen (Klick auf den Antwortbezug). */
    readonly onJumpToMessage?: (id: string) => void;
    /** Leuchtet diese Zeile gerade kurz auf (nach einem Sprung)? */
    readonly hervorgehoben?: boolean;
    readonly onEdit?: (messageId: string, body: string) => void | Promise<void>;
    /** Correct a voice attachment's transcript (see {@link ChatProps.onEditTranscript}). */
    readonly onEditTranscript?: (
        messageId: string,
        attachmentId: string,
        text: string
    ) => void | Promise<void>;
    /** Whether the current user may edit THIS message's transcript. */
    readonly canEditTranscript?: boolean;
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
        onSelectClick,
        onInfoClick,
        ausgewaehlt,
        onAuswahlUmschalten,
        onJumpToMessage,
        hervorgehoben,
        onEdit,
        onEditTranscript,
        canEditTranscript,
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
    // Attachment id whose transcript is currently being inline-edited (only one
    // at a time; a message carries a single voice attachment in practice), plus
    // its draft text. Null = not editing any transcript.
    const [editingTranscriptId, setEditingTranscriptId] = useState<string | null>(null);
    const [transcriptDraft, setTranscriptDraft] = useState(``);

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

    // Whether an inline image renders in this message — in bubbles mode the
    // image then drives the bubble width and the caption wraps underneath.
    const hasImageAttachment = (message.attachments ?? []).some(
        (a) => resolveAttachmentKind(a) === `image`
    );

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

    // Begin editing a transcript: seed the draft from the current text and mark
    // this attachment as the one being edited.
    const beginTranscriptEdit = useCallback((attachmentId: string, current: string) => {
        setEditingTranscriptId(attachmentId);
        setTranscriptDraft(current);
    }, []);

    const cancelTranscriptEdit = useCallback(() => {
        setEditingTranscriptId(null);
        setTranscriptDraft(``);
    }, []);

    const submitTranscriptEdit = useCallback(
        (attachmentId: string, original: string) => {
            const next = transcriptDraft.trim();
            // Empty or unchanged: treat as a cancel — an empty transcript is not a
            // correction, and re-saving the same text is a no-op round-trip.
            if (next.length === 0 || next === original.trim()) {
                cancelTranscriptEdit();
                return;
            }
            onEditTranscript?.(message.id, attachmentId, next);
            cancelTranscriptEdit();
        },
        [transcriptDraft, onEditTranscript, message.id, cancelTranscriptEdit]
    );

    const handleTranscriptKeyDown = (
        e: KeyboardEvent<HTMLTextAreaElement>,
        attachmentId: string,
        original: string
    ) => {
        if (e.key === `Escape`) {
            e.preventDefault();
            cancelTranscriptEdit();
            return;
        }
        // Mirror the message-edit guard: Enter commits, Shift+Enter inserts a
        // newline, and Enter during IME composition must not commit.
        if (e.key === `Enter` && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submitTranscriptEdit(attachmentId, original);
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
                    // Width behaviour differs by layout:
                    //  • bubbles (Signal-style): `w-full` — the image box spans the
                    //    whole bubble content width, so there is never a right-side
                    //    gap between the image edge and the bubble border.
                    //  • rows: `w-fit` — the thumbnail hugs the image inside the
                    //    full-width row instead of stretching a bordered box across it.
                    // `max-w-full` clamps to the bubble/row so wide images never overflow.
                    className={cn(
                        `focus-visible:ring-primary block h-auto max-w-full overflow-hidden rounded-md border bg-transparent p-0 leading-none hover:bg-transparent focus-visible:ring-2 focus-visible:outline-none`,
                        bubbles ? `w-full` : `w-fit`
                    )}
                >
                    <img
                        src={att.thumbnailUrl ?? att.url}
                        alt={att.name}
                        loading={`lazy`}
                        onLoad={
                            bubbles
                                ? (e) => {
                                      // Percentage-based max-widths are IGNORED during
                                      // intrinsic (shrink-to-fit) sizing, so the `w-fit`
                                      // bubble would compute its preferred width from the
                                      // image's NATURAL width while the drawn image is
                                      // clamped by `max-h` — leaving a right-side gap. An
                                      // explicit aspect-ratio (runtime-computed value →
                                      // inline style) makes CSS transfer the `max-h` cap
                                      // into the intrinsic width contribution, so the
                                      // bubble hugs the DRAWN image size for wide and
                                      // tall images alike.
                                      const { naturalWidth, naturalHeight } = e.currentTarget;
                                      if (naturalWidth > 0 && naturalHeight > 0) {
                                          e.currentTarget.style.aspectRatio = `${naturalWidth} / ${naturalHeight}`;
                                      }
                                  }
                                : undefined
                        }
                        // bubbles: `w-auto` sizes the image from its (ratio-
                        // transferred) intrinsic width, clamped by the bubble via
                        // `max-w-full` and by `max-h-80` so portrait images don't
                        // dominate the viewport; `object-contain` scales instead of
                        // cropping. rows: the original fixed thumbnail box, unchanged.
                        className={
                            bubbles
                                ? `h-auto max-h-80 w-auto max-w-full object-contain`
                                : `max-h-60 max-w-[min(20rem,100%)] object-cover`
                        }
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
            // Transcript note tone: on an own bubble the background is the primary
            // brand colour, so a `text-muted-foreground` (grey) note is unreadable
            // on it. Inside a primary bubble use the on-primary foreground at
            // reduced opacity; otherwise (rows layout, or the neutral `bg-muted`
            // other-bubble) keep the muted-but-readable grey. This mirrors the
            // meta-line's own `text-primary-foreground/70` reset.
            const noteMutedClass =
                bubbles && isMine ? `text-primary-foreground/70` : `text-muted-foreground`;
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
                            // Eine Sprachnachricht lädt niemand herunter, und
                            // die Abspielgeschwindigkeit ändert hier auch
                            // niemand. Beide Knöpfe sind in einer schmalen
                            // Sprechblase nur Platz, der der Zeitleiste fehlt —
                            // und die ist das Einzige, was man hier wirklich
                            // bedient.
                            hiddenControls={[`download`, `rate`]}
                        />
                    </Suspense>
                    {status === `pending` && (
                        // In-progress affordance: a subtle `animate-pulse` on the
                        // note communicates the transcript is actively being worked
                        // on (no spinner component — text-only in-progress cue,
                        // matching the composer/typing-indicator pulse convention).
                        // `motion-reduce:animate-none` respects prefers-reduced-motion,
                        // leaving the static localized note. `noteMutedClass` keeps it
                        // readable on own (primary) bubbles as well as neutral ones.
                        <span
                            data-testid={`chat-transcript-pending`}
                            className={cn(
                                `animate-pulse text-xs motion-reduce:animate-none`,
                                noteMutedClass
                            )}
                        >
                            {strings.transcribing}
                        </span>
                    )}
                    {status === `done` &&
                        att.transcript &&
                        // Inline edit mode for the transcript (author fixing a
                        // recognition error). Reuses the message-edit interaction:
                        // Enter commits, Shift+Enter newlines, Escape cancels.
                        (editingTranscriptId === att.id ? (
                            <div
                                data-chat-action={`transcript-edit`}
                                className={`mt-0.5 flex w-full flex-col gap-1.5`}
                            >
                                <Textarea
                                    data-chat-action={`transcript-edit-textarea`}
                                    data-testid={`chat-transcript-edit-textarea`}
                                    value={transcriptDraft}
                                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                                        setTranscriptDraft(e.target.value)
                                    }
                                    onKeyDown={(e) =>
                                        handleTranscriptKeyDown(e, att.id, att.transcript ?? ``)
                                    }
                                    autoFocus
                                    aria-label={strings.editTranscript}
                                    className={`min-h-[52px] text-xs text-foreground`}
                                />
                                <div className={`flex justify-end gap-1.5`}>
                                    <Button
                                        data-chat-action={`transcript-cancel-edit`}
                                        size={`sm`}
                                        variant={`outline`}
                                        className={`text-foreground`}
                                        onClick={cancelTranscriptEdit}
                                    >
                                        {strings.cancel}
                                    </Button>
                                    <Button
                                        data-chat-action={`transcript-save-edit`}
                                        data-testid={`chat-transcript-save-edit`}
                                        size={`sm`}
                                        onClick={() =>
                                            submitTranscriptEdit(att.id, att.transcript ?? ``)
                                        }
                                    >
                                        {strings.save}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <div className={`flex items-start gap-1`}>
                                <span
                                    data-testid={`chat-transcript`}
                                    className={`min-w-0 flex-1 text-xs italic`}
                                >
                                    „{att.transcript}“
                                </span>
                                {/* Small, unobtrusive info + edit affordances hugging
                                    the transcript. Icons inherit the note tone so
                                    they stay readable on both bubble colours. */}
                                <span
                                    className={cn(
                                        `flex shrink-0 items-center gap-0.5`,
                                        noteMutedClass
                                    )}
                                >
                                    {/* Click-popover (not a hover tooltip): the body may
                                        carry a link (e.g. privacy policy), which must stay
                                        open and clickable. */}
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button
                                                type={`button`}
                                                variant={`ghost`}
                                                size={`icon-xs`}
                                                data-chat-action={`transcript-info`}
                                                data-testid={`chat-transcript-info`}
                                                aria-label={strings.transcriptInfo}
                                                className={`size-5 [&_svg]:size-3.5`}
                                            >
                                                <Info aria-hidden />
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent
                                            side={`top`}
                                            className={`max-w-64 p-3 text-xs`}
                                            data-testid={`chat-transcript-info-tip`}
                                        >
                                            <p>{strings.transcriptInfoBody}</p>
                                            {strings.transcriptInfoHref &&
                                                strings.transcriptInfoLinkLabel && (
                                                    <a
                                                        href={strings.transcriptInfoHref}
                                                        target={`_blank`}
                                                        rel={`noreferrer`}
                                                        className={`mt-2 inline-block underline underline-offset-2`}
                                                        data-testid={`chat-transcript-info-link`}
                                                    >
                                                        {strings.transcriptInfoLinkLabel}
                                                    </a>
                                                )}
                                        </PopoverContent>
                                    </Popover>
                                    {onEditTranscript && canEditTranscript && (
                                        <Button
                                            type={`button`}
                                            variant={`ghost`}
                                            size={`icon-xs`}
                                            data-chat-action={`transcript-edit-open`}
                                            data-testid={`chat-transcript-edit`}
                                            aria-label={strings.editTranscript}
                                            title={strings.editTranscript}
                                            className={`size-5 [&_svg]:size-3.5`}
                                            onClick={() =>
                                                beginTranscriptEdit(att.id, att.transcript ?? ``)
                                            }
                                        >
                                            <Pencil aria-hidden />
                                        </Button>
                                    )}
                                </span>
                            </div>
                        ))}
                    {/* Fertig, aber OHNE Ergebnis — Stille, Rauschen, Musik.
                        Vorher rendete dieser Fall gar nichts: Die
                        Sprachnachricht stand ohne Text und ohne Erklärung da,
                        von „Transkription kaputt" nicht zu unterscheiden. Ein
                        Satz kostet nichts und beantwortet die Frage. */}
                    {status === `done` && !att.transcript && (
                        <span
                            data-testid={`chat-transcript-empty`}
                            className={cn(`text-xs`, noteMutedClass)}
                        >
                            {strings.transcriptEmpty}
                        </span>
                    )}
                    {status === `failed` && (
                        <span className={cn(`text-xs`, noteMutedClass)}>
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
    // Der Antwortbezug ist ein KNOPF, sobald ein Sprungziel bekannt ist.
    // „Worauf antwortet das?" ist die naheliegende Frage — und die Antwort
    // liegt einen Klick entfernt. Ohne Handler bleibt es ein stiller Kasten.
    const replyPreview = replyTo ? (
        <button
            type={onJumpToMessage ? `button` : undefined}
            data-chat-action={`reply-jump`}
            onClick={
                onJumpToMessage
                    ? (e) => {
                          e.stopPropagation();
                          onJumpToMessage(replyTo.id);
                      }
                    : undefined
            }
            disabled={!onJumpToMessage}
            className={cn(
                `my-1 flex max-w-md items-start gap-1 rounded-sm border-s-2 px-2 py-1 text-start text-xs`,
                onJumpToMessage && `cursor-pointer hover:brightness-95`,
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
        </button>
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
            // In `bubbles` mode the strip is tucked into the bubble's bottom
            // corner, Signal-style: a negative top margin (-mt-2.5) lifts the
            // ~h-5 chips so roughly half their height overlaps the bubble above,
            // `relative z-10` keeps them painted on top, and a small inline inset
            // (me-2 / ms-2 ≈ 8px) hugs the trailing/leading corner per ownership.
            // The strip stays in flow (it is not absolutely positioned), so it
            // still occupies layout space and the next row never collides with
            // the half that hangs onto the bubble.
            // In the rows layout it keeps its original detached row (mt-1, no
            // overlap) so that appearance is unchanged.
            <ul
                className={cn(
                    `flex flex-wrap gap-1`,
                    bubbles
                        ? cn(`relative z-10 -mt-2.5 w-fit`, isMine ? `me-2` : `ms-2`)
                        : `mt-1`
                )}
            >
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
                                // In bubbles mode a ring in the page background
                                // colour rings each chip so the overlap reads as
                                // "punched into" the bubble in both themes.
                                bubbles && `ring-background ring-2`,
                                // Chip fills must be OPAQUE: the chips overlap the
                                // bubble edge, so translucent tints would let the
                                // bubble colour bleed through the top half. The
                                // color-mix values reproduce the former /15 and /60
                                // alpha tints as solid colours over the page
                                // background.
                                r.byMe
                                    ? `border-[color-mix(in_oklab,var(--color-primary)_60%,var(--color-background))] bg-[color-mix(in_oklab,var(--color-primary)_15%,var(--color-background))] text-primary hover:bg-[color-mix(in_oklab,var(--color-primary)_15%,var(--color-background))] hover:text-primary`
                                    : `border-border bg-[color-mix(in_oklab,var(--color-muted)_60%,var(--color-background))] text-foreground hover:bg-muted hover:text-foreground`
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
                    {/* „Antworten" steht bewusst NICHT hier.
                        Der Knopf dafür liegt direkt daneben und ist immer
                        sichtbar — ein zweiter Weg zum selben Ziel füllt das
                        Menü, ohne etwas hinzuzufügen. Hierher gehört, was es
                        sonst nirgends gibt. */}
                    {message.body && (
                        <DropdownMenuItem
                            data-chat-action={`menu-copy`}
                            onSelect={() => {
                                void navigator.clipboard
                                    ?.writeText(message.body)
                                    .catch(() => undefined);
                            }}
                        >
                            <Copy /> {strings.copyText}
                        </DropdownMenuItem>
                    )}
                    {onSelectClick && (
                        <DropdownMenuItem
                            data-chat-action={`menu-select`}
                            onSelect={() => onSelectClick(message)}
                        >
                            <CheckSquare /> {strings.select}
                        </DropdownMenuItem>
                    )}
                    {onInfoClick && (
                        <DropdownMenuItem
                            data-chat-action={`menu-info`}
                            onSelect={() => onInfoClick(message)}
                        >
                            <Info /> {strings.info}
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

    // Ein Anruf ist keine Blase, sondern eine Notiz in der Mitte.
    //
    // Er trägt keinen Text, gehört niemandem „links oder rechts" und braucht
    // weder Reaktionen noch Antworten. Als Blase gestaltet stünde er quer zur
    // Bedeutung — er ist ein EREIGNIS im Gespräch, kein Beitrag. Deshalb: eine
    // zentrierte, ruhige Zeile, wie man sie aus jedem Messenger kennt.
    if (message.call) {
        const { outcome, duration, video } = message.call;
        const dauer =
            duration != null && duration >= 0
                ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, `0`)}`
                : ``;
        const text =
            outcome === `answered`
                ? (isMine ? strings.callOutgoing : strings.callIncoming).replace(
                      `{duration}`,
                      dauer
                  )
                : outcome === `missed`
                  ? strings.callMissed
                  : outcome === `declined`
                    ? strings.callDeclined
                    : strings.callFailed;
        // Ein verpasster Anruf ist das Einzige, was hier Aufmerksamkeit
        // verdient — und nur, wenn man ihn selbst verpasst hat.
        const verpasst = outcome === `missed` && !isMine;
        return (
            <div
                ref={setRefs}
                role={`listitem`}
                data-testid={`chat-message`}
                data-message-id={message.id}
                data-author-id={message.authorId}
                data-call={outcome}
                data-highlighted={hervorgehoben ? `true` : undefined}
                className={cn(
                    `flex w-full justify-center px-4 py-1.5 transition-colors duration-300`,
                    hervorgehoben && `bg-primary/25`
                )}
            >
                <div
                    className={cn(
                        `flex items-center gap-2 rounded-full border px-3 py-1 text-xs`,
                        verpasst
                            ? `border-destructive/40 bg-destructive/10 text-destructive`
                            : `border-border bg-muted/50 text-muted-foreground`
                    )}
                >
                    {video ? (
                        <Video className={`size-3.5 shrink-0`} aria-hidden />
                    ) : (
                        <Phone className={`size-3.5 shrink-0`} aria-hidden />
                    )}
                    <span data-testid={`chat-call-label`}>{text}</span>
                    <span className={`opacity-60`}>{formatTime(message.createdAt, locale)}</span>
                </div>
            </div>
        );
    }

    // Serverseitiges Systemereignis (z. B. „Angebot angenommen") — wie ein
    // Anruf eine zentrierte, ruhige Notiz, kein Beitrag. Entscheidend: NUR der
    // Server setzt `systemEvent`. Tippt jemand denselben Wortlaut, bleibt es
    // eine gewöhnliche Blase (unten) — die Nachahmung ist damit erkennbar und
    // kann nicht als echtes Ereignis durchgehen.
    if (message.systemEvent) {
        return (
            <div
                ref={setRefs}
                role={`listitem`}
                data-testid={`chat-message`}
                data-message-id={message.id}
                data-author-id={message.authorId}
                data-system-event={`true`}
                data-highlighted={hervorgehoben ? `true` : undefined}
                className={cn(
                    `flex w-full justify-center px-4 py-1.5 transition-colors duration-300`,
                    hervorgehoben && `bg-primary/25`
                )}
            >
                <div
                    className={`flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs text-muted-foreground`}
                >
                    <Info className={`size-3.5 shrink-0`} aria-hidden />
                    <span data-testid={`chat-system-event-label`}>{message.body}</span>
                    <span className={`opacity-60`}>{formatTime(message.createdAt, locale)}</span>
                </div>
            </div>
        );
    }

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
                // Im Auswahlmodus schaltet ein Klick irgendwo auf die Zeile
                // die Auswahl um — wie bei Signal. Der sonstige Klick-Zweck
                // (Sprung zur Nachricht o. Ä.) ruht so lange.
                onClick={onAuswahlUmschalten ?? (onClick ? handleClick : undefined)}
                onKeyDown={onClick ? handleRowKeyDown : undefined}
                tabIndex={onAuswahlUmschalten || onClick ? 0 : undefined}
                aria-selected={ausgewaehlt}
                data-selected={ausgewaehlt ? `true` : undefined}
                data-highlighted={hervorgehoben ? `true` : undefined}
                className={cn(
                    `group/message flex w-full px-4`,
                    grouped ? `pt-0.5 pb-0.5` : `pt-3 pb-1`,
                    isMine ? `justify-end` : `justify-start`,
                    onAuswahlUmschalten && `cursor-pointer`,
                    ausgewaehlt && `bg-primary/10`,
                    // Kurzes Aufleuchten nach einem Sprung. Ohne es steht die
                    // Liste zwar an der richtigen Stelle, aber welche Zeile
                    // gemeint war, muesste man raten.
                    `transition-colors duration-300`,
                    hervorgehoben && `bg-primary/25`,
                    onClick &&
                        `focus-visible:ring-primary cursor-pointer rounded-sm focus-visible:ring-2 focus-visible:outline-none`
                )}
            >
                {showAvatar && !isMine && (
                    <div className={`me-2 w-8 shrink-0 self-end`}>
                        {!grouped && (
                            <Avatar
                                displayName={author?.name ?? `?`}
                                imageUrl={author?.avatarUrl}
                                className={`h-8 w-8`}
                            />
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
                                <div
                                    className={cn(
                                        `whitespace-pre-wrap break-words`,
                                        // Signal-style caption: when an image drives
                                        // the bubble width, the caption must not widen
                                        // the bubble past the image (that would re-open
                                        // the right-side gap next to the image). `w-0`
                                        // removes the text's intrinsic-width
                                        // contribution; `min-w-full` stretches it back
                                        // to the image-driven bubble width at layout,
                                        // so the text wraps underneath the image.
                                        hasImageAttachment && `w-0 min-w-full`
                                    )}
                                >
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
            data-highlighted={hervorgehoben ? `true` : undefined}
            // Wie in der Blasen-Ansicht: Im Auswahlmodus schaltet ein Klick
            // irgendwo auf die Zeile die Auswahl um.
            onClick={onAuswahlUmschalten ?? (onClick ? handleClick : undefined)}
            onKeyDown={onClick ? handleRowKeyDown : undefined}
            tabIndex={onAuswahlUmschalten || onClick ? 0 : undefined}
            aria-selected={ausgewaehlt}
            data-selected={ausgewaehlt ? `true` : undefined}
            className={cn(
                `group/message relative flex w-full gap-3 px-4`,
                grouped ? `pt-0.5 pb-0.5` : `pt-3 pb-1`,
                message.failed && `bg-destructive/5`,
                onAuswahlUmschalten && `cursor-pointer`,
                ausgewaehlt && `bg-primary/10`,
                `transition-colors duration-300`,
                hervorgehoben && `bg-primary/25`,
                onClick &&
                    `focus-visible:ring-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none`
            )}
        >
            {showAvatar && (
                <div className={`w-9 shrink-0`}>
                    {!grouped && (
                        <Avatar
                            displayName={author?.name ?? `?`}
                            imageUrl={author?.avatarUrl}
                            className={`h-8 w-8`}
                        />
                    )}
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
