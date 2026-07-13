import { Download, X } from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";
import { Button } from "../../ui/button";
import type { ChatAttachment, ChatAttachmentKind } from "./types";

/**
 * Resolve the rendering kind of an attachment: prefer the explicit `kind`,
 * otherwise derive it from the MIME type. Unknown types fall back to `file`.
 */
export const resolveAttachmentKind = (att: ChatAttachment): ChatAttachmentKind => {
    if (att.kind) return att.kind;
    const mime = att.mimeType ?? ``;
    if (mime.startsWith(`image/`)) return `image`;
    if (mime.startsWith(`video/`)) return `video`;
    if (mime.startsWith(`audio/`)) return `voice`;
    return `file`;
};

export interface LightboxSource {
    readonly kind: `image` | `video`;
    readonly src: string;
    readonly downloadHref: string;
    readonly name: string;
}

interface MediaLightboxProps {
    readonly source: LightboxSource | null;
    readonly onClose: () => void;
    readonly closeLabel: string;
    readonly downloadLabel: string;
    readonly zIndex?: number;
}

/**
 * Full-screen overlay preview for image/video attachments — closes on the
 * backdrop, the X button, or Escape; a button downloads the original. Lives
 * at the Chat level (not per row) so it survives row virtualization.
 */
export const MediaLightbox = ({
    source,
    onClose,
    closeLabel,
    downloadLabel,
    zIndex = 60
}: MediaLightboxProps) => {
    const overlayRef = useRef<HTMLDivElement | null>(null);
    const closeButtonRef = useRef<HTMLButtonElement | null>(null);
    // The element that had focus before the lightbox opened (typically the
    // attachment thumbnail button) — restored on close so keyboard focus never
    // gets lost behind the overlay.
    const previousFocusRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        if (!source) return;
        previousFocusRef.current = (document.activeElement as HTMLElement | null) ?? null;
        // Move focus into the dialog so Tab cycles its controls, not the
        // background content `aria-modal` claims is inert.
        const focusRaf = requestAnimationFrame(() => closeButtonRef.current?.focus());

        const onKey = (e: KeyboardEvent) => {
            if (e.key === `Escape`) {
                onClose();
                return;
            }
            if (e.key !== `Tab`) return;
            // Focus trap: keep Tab / Shift+Tab within the overlay's controls.
            const overlay = overlayRef.current;
            if (!overlay) return;
            const focusable = Array.from(
                overlay.querySelectorAll<HTMLElement>(
                    `a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])`
                )
            ).filter((el) => el.offsetParent !== null || el === document.activeElement);
            if (focusable.length === 0) {
                e.preventDefault();
                return;
            }
            const first = focusable[0]!;
            const last = focusable[focusable.length - 1]!;
            const active = document.activeElement as HTMLElement | null;
            if (e.shiftKey && (active === first || !overlay.contains(active))) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (active === last || !overlay.contains(active))) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener(`keydown`, onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = `hidden`;
        return () => {
            cancelAnimationFrame(focusRaf);
            document.removeEventListener(`keydown`, onKey);
            document.body.style.overflow = prev;
            // Restore focus to whatever opened the lightbox.
            previousFocusRef.current?.focus?.();
        };
    }, [source, onClose]);

    if (!source) return null;

    return (
        <div
            ref={overlayRef}
            role={`dialog`}
            aria-modal={`true`}
            aria-label={source.name || closeLabel}
            onClick={onClose}
            style={{ zIndex } as CSSProperties}
            className={`fixed inset-0 flex flex-col bg-black/85 backdrop-blur-sm`}
            data-testid={`chat-lightbox`}
        >
            <div className={`flex items-center justify-end gap-1 p-3`}>
                <Button
                    asChild
                    size={`icon`}
                    variant={`ghost`}
                    className={`size-9 text-white hover:bg-white/10 hover:text-white`}
                >
                    <a
                        href={source.downloadHref}
                        download={source.name || ``}
                        aria-label={downloadLabel}
                        title={downloadLabel}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <Download className={`size-5`} aria-hidden />
                    </a>
                </Button>
                <Button
                    ref={closeButtonRef}
                    type={`button`}
                    size={`icon`}
                    variant={`ghost`}
                    onClick={onClose}
                    aria-label={closeLabel}
                    title={closeLabel}
                    className={`size-9 text-white hover:bg-white/10 hover:text-white`}
                >
                    <X className={`size-5`} aria-hidden />
                </Button>
            </div>
            <div className={`flex min-h-0 flex-1 items-center justify-center p-4 sm:p-8`}>
                {source.kind === `image` ? (
                    <img
                        src={source.src}
                        alt={source.name}
                        onClick={(e) => e.stopPropagation()}
                        className={`max-h-full max-w-full rounded-md object-contain shadow-2xl`}
                    />
                ) : (
                    <video
                        src={source.src}
                        controls
                        autoPlay
                        onClick={(e) => e.stopPropagation()}
                        className={`max-h-full max-w-full rounded-md shadow-2xl`}
                    />
                )}
            </div>
        </div>
    );
};

export default MediaLightbox;
