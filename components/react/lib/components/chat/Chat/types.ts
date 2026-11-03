import type { CSSProperties, ReactNode } from "react";
import type { EmojiPickerStrings } from "../../input/emojiPicker/types";

export interface ChatUser {
    readonly id: string;
    readonly name: string;
    readonly avatarUrl?: string;
}

export interface ChatReaction {
    readonly emoji: string;
    readonly userIds: ReadonlyArray<string>;
}

export type ChatAttachmentKind = `image` | `video` | `voice` | `file`;

/**
 * Message layout. `rows` (default) is the Slack/Discord-style full-width list
 * (avatar + author header + body stacked). `bubbles` is the Signal/Messenger
 * style: own messages right-aligned, others left-aligned, each in a rounded
 * speech bubble. Bubbles read best in one-to-one conversations.
 */
export type ChatLayout = `rows` | `bubbles`;

export type ChatTranscriptStatus = `pending` | `done` | `failed`;

export interface ChatAttachment {
    readonly id: string;
    readonly name: string;
    readonly url: string;
    readonly mimeType?: string;
    readonly size?: number;
    /**
     * Explicit media kind. When omitted it is derived from `mimeType`
     * (image/* → image, video/* → video, audio/* → voice, else file).
     * Drives rich rendering: image/video render inline with a full-screen
     * lightbox, voice renders an audio player + transcript.
     */
    readonly kind?: ChatAttachmentKind;
    /** Optional thumbnail/poster URL for image/video previews. */
    readonly thumbnailUrl?: string;
    /** Transcript text for a voice attachment (shown under the player). */
    readonly transcript?: string | null;
    /** Transcription lifecycle for a voice attachment. */
    readonly transcriptStatus?: ChatTranscriptStatus | null;
}

export interface ChatMessage {
    readonly id: string;
    readonly authorId: string;
    readonly body: string;
    /** Epoch milliseconds. */
    readonly createdAt: number;
    /** Epoch milliseconds. Presence implies the message was edited. */
    readonly editedAt?: number;
    /** The id of the message this is a reply to. */
    readonly replyToId?: string;
    readonly reactions?: ReadonlyArray<ChatReaction>;
    readonly attachments?: ReadonlyArray<ChatAttachment>;
    /** Optimistic state: render with reduced opacity + spinner. */
    readonly pending?: boolean;
    /** Send failed — render with destructive styling + retry affordance. */
    readonly failed?: boolean;
    /** User ids of viewers that have seen this message; used for receipts. */
    readonly readBy?: ReadonlyArray<string>;
    /** Free-form metadata kept opaque by the component. */
    readonly metadata?: Readonly<Record<string, unknown>>;
    /**
     * Anruf statt Nachricht.
     *
     * Ein Anruf gehört in dieselbe Zeitleiste: Er passiert zwischen denselben
     * Beteiligten, an einer bestimmten Stelle im Verlauf, und man sucht ihn
     * genau dort. Ohne Eintrag ist er hinterher spurlos — und ein VERPASSTER
     * Anruf überhaupt nicht erkennbar.
     *
     * Die Richtung steht bewusst NICHT hier: `authorId` sagt, wer angerufen
     * hat; ob das für den Betrachter ein- oder ausgehend ist, ergibt sich aus
     * `currentUserId`.
     */
    readonly call?: ChatCall;
    /**
     * Serverseitiges Systemereignis (z. B. „Angebot angenommen/abgelehnt").
     *
     * Wird AUSSCHLIESSLICH vom Server gesetzt. Solche Zeilen werden als
     * zentrierte Systemnotiz gerendert (keine Blase, keine Reaktionen/Antworten),
     * sodass eine vom Nutzer getippte Nachricht mit demselben Wortlaut als
     * gewöhnliche Blase erscheint und die Nachahmung auffliegt.
     */
    readonly systemEvent?: boolean;
}

export type ChatCallOutcome = `answered` | `missed` | `declined` | `failed`;

export interface ChatCall {
    readonly outcome: ChatCallOutcome;
    /** Dauer in Sekunden; nur bei `answered` gesetzt. */
    readonly duration?: number | null;
    /** Videoanruf statt reiner Sprache. */
    readonly video?: boolean;
}

export interface ChatLoadOlderResponse {
    readonly messages: ReadonlyArray<ChatMessage>;
    readonly hasMore: boolean;
}

export interface ChatSendInput {
    readonly body: string;
    readonly replyToId?: string;
    /** Already-uploaded attachments (have a URL). */
    readonly attachments?: ReadonlyArray<ChatAttachment>;
    /**
     * Raw files staged in the composer that still need uploading. The
     * consumer's `onSend` is responsible for uploading them (with `body`
     * as the optional caption). Present only when `enableAttachments` /
     * `enableVoice` are set.
     */
    readonly files?: ReadonlyArray<File>;
}

export interface ChatProps {
    /** The full ordered list of messages, oldest first. */
    readonly messages: ReadonlyArray<ChatMessage>;
    /** Lookup of user id → user. Author rendering reads from here. */
    readonly users: Readonly<Record<string, ChatUser>>;
    /** The id of the user currently viewing the chat. */
    readonly currentUserId: string;
    /**
     * Called when the user scrolls near the top of the message list. The
     * consumer is responsible for prepending the older messages to `messages`
     * and updating `hasMore`. The component only awaits the returned promise to
     * sequence successive page loads — it does not read the resolved value, so
     * returning `Promise<void>` is fine; a `ChatLoadOlderResponse` is also
     * accepted for consumers that prefer to surface the page result.
     */
    readonly loadOlder?: () => void | Promise<void | ChatLoadOlderResponse>;
    /** True when more messages exist above the loaded window. */
    readonly hasMore?: boolean;
    /** Drives the top-of-list loading spinner. */
    readonly loadingOlder?: boolean;
    /** User ids that are currently typing (excluding `currentUserId`). */
    readonly typingUserIds?: ReadonlyArray<string>;
    readonly onSend?: (input: ChatSendInput) => void | Promise<void>;
    readonly onEdit?: (messageId: string, body: string) => void | Promise<void>;
    /**
     * Correct a voice attachment's transcript text (fix recognition errors).
     * When set, an edit (pencil) affordance appears next to a `done` transcript
     * for messages the current user may correct — the author of the voice
     * message, plus (consumer's call) staff with conversation access. `text` is
     * the new transcript. Wiring authorisation is the consumer's job; the UI
     * only offers the affordance where `canEditTranscript` returns true.
     */
    readonly onEditTranscript?: (
        messageId: string,
        attachmentId: string,
        text: string
    ) => void | Promise<void>;
    /**
     * Predicate deciding whether the current user may edit a given message's
     * transcript. Defaults to "own messages only" (author can fix their own).
     * Consumers grant staff access by returning true for operator sessions.
     * Only consulted when {@link onEditTranscript} is set.
     */
    readonly canEditTranscript?: (message: ChatMessage) => boolean;
    readonly onDelete?: (messageId: string) => void | Promise<void>;
    readonly onReact?: (messageId: string, emoji: string) => void | Promise<void>;
    readonly onUnreact?: (messageId: string, emoji: string) => void | Promise<void>;
    readonly onRetry?: (messageId: string) => void | Promise<void>;
    readonly onMessageClick?: (message: ChatMessage) => void;
    /** Disables the composer + per-message action menu. */
    readonly readOnly?: boolean;
    /** Hide avatars / display-name labels and collapse to a compact list. */
    readonly showAvatars?: boolean;
    /** Insert a sticky day divider between messages from different days. */
    readonly showDateDividers?: boolean;
    /**
     * When true, consecutive messages from the same author within a
     * short window collapse their author header / avatar so the rows
     * read as a single "burst" — like Slack / Discord do.
     */
    readonly groupConsecutiveMessages?: boolean;
    /**
     * Message layout (default `rows`). `bubbles` switches to the
     * Signal/Messenger style: own messages right, others left, each in a
     * rounded speech bubble. See {@link ChatLayout}.
     */
    readonly layout?: ChatLayout;
    /** Quick-pick emoji set rendered in the reaction popover. */
    readonly availableReactions?: ReadonlyArray<string>;
    /** Maximum characters the composer accepts before refusing input. */
    readonly maxBodyLength?: number;
    /** Rendered when `messages` is empty. */
    readonly emptyState?: ReactNode;
    /** Number of items kept rendered outside the viewport for smoother scroll. */
    readonly overscanCount?: number;
    readonly inputPlaceholder?: string;
    /**
     * BCP-47 locale used to format message timestamps and date dividers
     * (`Intl.DateTimeFormat`). Defaults to the active `MowsContext` language
     * code, falling back to the browser locale when Chat is rendered
     * standalone. Set it explicitly to decouple date/time formatting from the
     * UI-string locale.
     */
    readonly locale?: string;
    /**
     * Partial override of the built-in UI strings (merged over
     * DEFAULT_CHAT_STRINGS). Use for localisation.
     */
    readonly strings?: Partial<ChatStrings>;
    /**
     * Partial override of the embedded {@link EmojiPicker}'s own strings
     * (search placeholder, category names, …). Forwarded to every emoji
     * picker Chat renders — the composer's picker and the per-message
     * reaction picker — so a fully-localised chat also localises its emoji
     * surfaces. The picker's English defaults apply for any key left unset.
     */
    readonly emojiPickerStrings?: Partial<EmojiPickerStrings>;
    /**
     * Render extra content for a message, below its body/attachments —
     * e.g. a custom card driven by `message.metadata` (offer/invoice, a
     * link preview, …). Return null to render nothing.
     */
    readonly renderMessageExtra?: (message: ChatMessage) => ReactNode;
    /**
     * Opt-in: let the composer stage file attachments. Staged files are
     * surfaced as raw `File`s on `ChatSendInput.files` so the consumer can
     * upload them; `body` doubles as the caption.
     */
    readonly enableAttachments?: boolean;
    /** Opt-in: let the composer record a voice message (MediaRecorder). */
    readonly enableVoice?: boolean;
    /**
     * Opt-in: show an emoji button in the composer that opens the full
     * {@link EmojiPicker} (search + categories) and inserts the chosen emoji at
     * the caret. The per-message reaction popover always offers the full picker
     * regardless of this flag; this only adds it to the composer.
     */
    readonly enableEmojiPicker?: boolean;
    /**
     * Show the small hint line under the composer input ("Enter to send · …").
     * Defaults to `true`. Set to `false` to remove it from the visible layout —
     * the keyboard behaviour stays accessible via the textarea's
     * `aria-keyshortcuts` / `aria-describedby` and the send button's tooltip, so
     * assistive tech and hover discovery are unaffected. Consumers hide it to
     * keep the composer row short (e.g. to align its bottom edge with a
     * neighbouring footer).
     */
    readonly showComposerHint?: boolean;
    /** Per-attachment upload size limit in bytes (composer staging guard). */
    readonly maxAttachmentBytes?: number;
    readonly className?: string;
    readonly style?: CSSProperties;
}

export interface ChatStrings {
    readonly sendButton: string;
    readonly inputPlaceholder: string;
    readonly cancel: string;
    readonly save: string;
    readonly edit: string;
    readonly delete: string;
    readonly reply: string;
    readonly react: string;
    readonly retry: string;
    readonly editedLabel: string;
    readonly replyingTo: string;
    readonly typingOne: string;
    readonly typingTwo: string;
    readonly typingMany: string;
    readonly loadingOlder: string;
    readonly noMore: string;
    readonly newMessages: string;
    /** Plural jump-to-latest pill; `{count}` is replaced with the missed count. */
    readonly newMessagesMany: string;
    readonly emptyTitle: string;
    readonly emptyDescription: string;
    readonly today: string;
    readonly yesterday: string;
    readonly attachmentsLabel: string;
    /** Read-receipt label; `{count}` is replaced with the number of viewers. */
    readonly readByLabel: string;
    readonly composerHint: string;
    readonly sendFailed: string;
    /** Composer error shown when the consumer's `onSend` promise rejects. */
    readonly sendFailedComposer: string;
    /** Accessible name + tooltip for the per-message overflow action menu. */
    readonly moreActions: string;
    /** Menüeintrag: den Text der Nachricht in die Zwischenablage legen. */
    readonly copyText: string;
    /** Rückmeldung nach dem Kopieren. */
    readonly copiedText: string;
    /** Menüeintrag: Angaben zur Nachricht anzeigen. */
    readonly info: string;
    /** Überschrift der Info-Ansicht. */
    readonly infoTitle: string;
    readonly infoAuthor: string;
    readonly infoSent: string;
    readonly infoEdited: string;
    readonly infoStatus: string;
    readonly infoStatusSending: string;
    readonly infoStatusSent: string;
    readonly infoStatusFailed: string;
    readonly infoAttachments: string;
    readonly infoId: string;
    /** Menüeintrag: Mehrfachauswahl beginnen. */
    readonly select: string;
    /** Kopfzeile im Auswahlmodus, `{n}` wird ersetzt. */
    readonly selectedCount: string;
    /** Auswahl verlassen. */
    readonly cancelSelection: string;
    // Rich media (inline attachments, lightbox, voice transcript, composer).
    readonly transcribing: string;
    /** Transkription fertig, aber ohne Ergebnis (Stille, Rauschen, Musik). */
    readonly transcriptEmpty: string;
    /** Anrufzeile: `{duration}` wird ersetzt. */
    readonly callOutgoing: string;
    readonly callIncoming: string;
    readonly callMissed: string;
    readonly callDeclined: string;
    readonly callFailed: string;
    /** Vorangestellt, wenn es ein Videoanruf war. */
    readonly callVideo: string;
    readonly transcriptUnavailable: string;
    /**
     * Accessible name of the little info affordance next to a voice
     * transcript. Its popover body is {@link transcriptInfoBody}.
     */
    readonly transcriptInfo: string;
    /** Short, friendly explanation shown in the transcript info popover. */
    readonly transcriptInfoBody: string;
    /**
     * Optional link target rendered under the info body (e.g. the consumer's
     * privacy policy). The link only renders when BOTH this and
     * {@link transcriptInfoLinkLabel} are set.
     */
    readonly transcriptInfoHref?: string;
    /** Text of the optional info link. */
    readonly transcriptInfoLinkLabel?: string;
    /** Accessible name + tooltip of the "edit transcript" pencil affordance. */
    readonly editTranscript: string;
    readonly openPreview: string;
    readonly closePreview: string;
    readonly downloadOriginal: string;
    readonly attachFiles: string;
    readonly recordVoice: string;
    readonly stopRecording: string;
    readonly recording: string;
    readonly recordingStopped: string;
    readonly removeAttachment: string;
    readonly attachmentTooLarge: string;
    readonly microphoneUnavailable: string;
    readonly insertEmoji: string;
}

export const DEFAULT_CHAT_STRINGS: ChatStrings = {
    sendButton: `Send`,
    inputPlaceholder: `Write a message…`,
    cancel: `Cancel`,
    save: `Save`,
    edit: `Edit`,
    delete: `Delete`,
    reply: `Reply`,
    react: `React`,
    retry: `Retry`,
    editedLabel: `edited`,
    replyingTo: `Replying to`,
    typingOne: `{name} is typing…`,
    typingTwo: `{a} and {b} are typing…`,
    typingMany: `{count} people are typing…`,
    loadingOlder: `Loading older messages…`,
    noMore: `Beginning of conversation`,
    newMessages: `New messages — jump to latest`,
    newMessagesMany: `{count} new messages — jump to latest`,
    emptyTitle: `No messages yet`,
    emptyDescription: `Be the first to write something.`,
    today: `Today`,
    yesterday: `Yesterday`,
    attachmentsLabel: `Attachments`,
    readByLabel: `Read by {count}`,
    composerHint: `Enter to send · Shift+Enter for newline`,
    sendFailed: `Couldn't send — click to retry`,
    sendFailedComposer: `Couldn't send. Check your connection and try again.`,
    moreActions: `More actions`,
    copyText: `Copy text`,
    copiedText: `Text copied`,
    info: `Info`,
    infoTitle: `Message details`,
    infoAuthor: `From`,
    infoSent: `Sent`,
    infoEdited: `Edited`,
    infoStatus: `Status`,
    infoStatusSending: `Sending …`,
    infoStatusSent: `Sent`,
    infoStatusFailed: `Failed`,
    infoAttachments: `Attachments`,
    infoId: `ID`,
    select: `Select`,
    selectedCount: `{n} selected`,
    cancelSelection: `Cancel`,
    transcribing: `Transcribing…`,
    transcriptEmpty: `No speech detected`,
    callOutgoing: `Outgoing call · {duration}`,
    callIncoming: `Incoming call · {duration}`,
    callMissed: `Missed call`,
    callDeclined: `Call declined`,
    callFailed: `Call failed`,
    callVideo: `Video`,
    transcriptUnavailable: `Transcription unavailable.`,
    transcriptInfo: `About this transcript`,
    transcriptInfoBody: `We transcribe voice messages so everyone can read them at a glance — no need to listen again. If a word came out wrong, you can fix it.`,
    editTranscript: `Edit transcript`,
    openPreview: `Open preview`,
    closePreview: `Close`,
    downloadOriginal: `Download original`,
    attachFiles: `Attach files`,
    recordVoice: `Record voice message`,
    stopRecording: `Stop recording`,
    recording: `Recording…`,
    recordingStopped: `Recording stopped`,
    removeAttachment: `Remove attachment`,
    attachmentTooLarge: `File is too large.`,
    microphoneUnavailable: `Microphone unavailable.`,
    insertEmoji: `Insert emoji`
};

export const DEFAULT_AVAILABLE_REACTIONS: ReadonlyArray<string> = [
    `👍`,
    `❤️`,
    `😂`,
    `🎉`,
    `🤔`,
    `😢`,
    `🔥`,
    `👀`
];
