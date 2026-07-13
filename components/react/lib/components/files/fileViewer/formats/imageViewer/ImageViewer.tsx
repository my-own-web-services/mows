import { ImageOff } from "lucide-react";
import * as React from "react";
import { PureComponent, type CSSProperties } from "react";
import { cn } from "../../../../../lib/utils";
import { MowsContext } from "../../../../../lib/mowsContext/MowsContext";
import { Skeleton } from "../../../../ui/skeleton";

const DEFAULT_STRINGS = {
    loadError: `Image failed to load`
};

export interface ImageViewerProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly src: string;
    readonly alt?: string;
    readonly width?: number;
    readonly height?: number;
    /**
     * Hint that this viewer is one of many on screen (lists, strips,
     * galleries). Switches the underlying <img> to native lazy loading
     * + async decoding so off-screen images don't block paint, and uses
     * `low` fetch priority so the browser de-prioritises them against
     * primary content. `width` / `height`, when provided, are forwarded
     * as intrinsic attributes so the layout reserves space before the
     * pixels arrive.
     */
    readonly embedded?: boolean;
}

interface ImageViewerState {
    readonly status: `loading` | `loaded` | `error`;
}

export default class ImageViewer extends PureComponent<ImageViewerProps, ImageViewerState> {
    // Picks up the translated `imageViewer` strings when rendered inside a
    // <MowsProvider>; falls back to the built-in English DEFAULT_STRINGS.
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;

    state: ImageViewerState = { status: `loading` };

    componentDidUpdate = (prev: ImageViewerProps): void => {
        // A new source resets the load lifecycle so a previously-failed image
        // isn't stuck on its error state after the src is swapped.
        if (prev.src !== this.props.src) this.setState({ status: `loading` });
    };

    private handleLoad = (): void => {
        if (this.state.status !== `loaded`) this.setState({ status: `loaded` });
    };
    private handleError = (): void => {
        if (this.state.status !== `error`) this.setState({ status: `error` });
    };

    render = () => {
        const { src, alt, width, height, embedded } = this.props;
        const { status } = this.state;
        const t = { ...DEFAULT_STRINGS, ...(this.context?.t?.imageViewer ?? {}) };
        // A skeleton is only shown when the intrinsic size is known — otherwise
        // we'd reserve an arbitrary box that jumps when the real image lands.
        const showSkeleton = status === `loading` && width !== undefined && height !== undefined;
        return (
            <div
                style={{ ...this.props.style }}
                className={cn(
                    `ImageViewer relative flex h-full w-full items-center justify-center`,
                    this.props.className
                )}
            >
                {status === `error` ? (
                    <div
                        role={`img`}
                        aria-label={alt || t.loadError}
                        className={`flex flex-col items-center justify-center gap-2 p-4 text-center text-muted-foreground`}
                    >
                        <ImageOff className={`size-8 text-destructive`} />
                        <span className={`block max-w-full truncate text-sm`}>{t.loadError}</span>
                    </div>
                ) : (
                    <img
                        src={src}
                        loading={embedded ? `lazy` : `eager`}
                        decoding={embedded ? `async` : undefined}
                        fetchPriority={embedded ? `low` : undefined}
                        width={width}
                        height={height}
                        draggable={false}
                        alt={alt ?? ``}
                        onLoad={this.handleLoad}
                        onError={this.handleError}
                        className={`max-h-full max-w-full object-contain`}
                    />
                )}
                {showSkeleton && (
                    <Skeleton className={`absolute inset-0 rounded-none`} />
                )}
            </div>
        );
    };
}
