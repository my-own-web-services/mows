import { type MouseEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { Button } from "../../../../ui/button";

/**
 * Slim floating progress indicator for the YouTube-mobile-style
 * `persistentProgress` mode of `<VideoViewer>`.
 *
 * Rendered as a thin full-width bar docked to the bottom edge that stays
 * visible while the full control bar is hidden, mirroring position +
 * buffered extent. Tapping it reveals the controls (which then render the
 * full interactive seek row instead). Purely presentational — all playback
 * state is pushed in by the parent.
 */
export interface PersistentProgressBarProps {
    /** Whether the collapsed bar is currently shown. When false it fades
     * out and drops out of the pointer/tab order (mirrors ControlBar's
     * hidden state so the two never overlap interactively). */
    readonly visible: boolean;
    /** Played portion of the clip, 0–100. */
    readonly positionPercent: number;
    /** Buffered portion of the clip, 0–100. */
    readonly bufferedPercent: number;
    /** Invoked when the user taps the collapsed bar. */
    readonly onRevealControls: () => void;
    /** Accessible name — the bar doubles as the "reveal controls" button. */
    readonly label: string;
    readonly className?: string;
}

export const PersistentProgressBar = ({
    visible,
    positionPercent,
    bufferedPercent,
    onRevealControls,
    label,
    className
}: PersistentProgressBarProps) => {
    const stopPropagation = (e: MouseEvent | PointerEvent): void => {
        e.stopPropagation();
    };
    const clampedPosition = Math.min(Math.max(positionPercent, 0), 100);
    const clampedBuffered = Math.min(Math.max(bufferedPercent, 0), 100);
    return (
        <div
            // Positioning shell only; the interactive surface is the Button
            // inside (library primitive, not a raw clickable <div>).
            className={cn(
                `VideoViewerPersistentProgress absolute right-0 bottom-0 left-0 z-10 flex h-4 items-end px-1 pb-[3px] transition-opacity duration-200`,
                visible ? `opacity-100` : `pointer-events-none opacity-0`,
                className
            )}
            onPointerDown={stopPropagation}
            onClick={stopPropagation}
        >
            <Button
                variant={`ghost`}
                aria-label={label}
                onClick={onRevealControls}
                className={`group h-5 w-full justify-start rounded-none p-0 hover:bg-transparent`}
            >
                {/* Buffered layer sits behind the played layer; both anchor
                  * to the inline start so dir="rtl" mirrors the fills the
                  * same way the Radix seek slider does. */}
                <span
                    className={`relative block h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover:h-1.5`}
                >
                    <span
                        data-testid={`persistent-progress-buffered`}
                        className={`absolute inset-y-0 start-0 rounded-full bg-white/40`}
                        style={{ width: `${clampedBuffered}%` }}
                    />
                    <span
                        data-testid={`persistent-progress-played`}
                        className={`absolute inset-y-0 start-0 rounded-full bg-white`}
                        style={{ width: `${clampedPosition}%` }}
                    />
                </span>
            </Button>
        </div>
    );
};

export default PersistentProgressBar;
