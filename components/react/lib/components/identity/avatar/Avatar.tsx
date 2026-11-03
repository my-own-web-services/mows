import { cn } from "@/lib/utils";
import { type CSSProperties, PureComponent } from "react";
import { Skeleton } from "@/components/ui/skeleton";

interface AvatarProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly displayName?: string;
    /**
     * Optional image URL. When set (and it loads), the avatar renders the image
     * cropped to the circle (`object-cover`) instead of the initial. On load
     * error — or when omitted/empty — it falls back to the `displayName` initial
     * (or the skeleton when there is no name either). This keeps the initial as
     * a robust default so a broken/slow image never leaves an empty avatar.
     */
    readonly imageUrl?: string;
    /** Alternative text for the image (defaults to `displayName`). */
    readonly alt?: string;
}

interface AvatarState {
    /** Set once the image fails to load so we fall back to the initial. */
    readonly imageFailed: boolean;
}

export default class Avatar extends PureComponent<AvatarProps, AvatarState> {
    constructor(props: AvatarProps) {
        super(props);
        this.state = { imageFailed: false };
    }

    componentDidUpdate = (prevProps: AvatarProps) => {
        // A new source is a fresh chance to load — clear a previous failure so
        // swapping `imageUrl` (e.g. after an avatar upload) retries the image.
        if (prevProps.imageUrl !== this.props.imageUrl && this.state.imageFailed) {
            this.setState({ imageFailed: false });
        }
    };

    private handleError = () => {
        this.setState({ imageFailed: true });
    };

    render = () => {
        const userName = this.props.displayName;
        const showImage = !!this.props.imageUrl && !this.state.imageFailed;

        return (
            <div
                style={{ ...this.props.style }}
                className={cn(
                    // Explicit text-foreground: the circle always paints
                    // bg-background, so the initial must pair with foreground
                    // instead of inheriting the surrounding text colour (which
                    // is dark on e.g. active sidebar rows -> dark-on-dark).
                    // Static border only — the Avatar is a presentational
                    // element, not interactive, so it must NOT grow a hover
                    // affordance (a `hover:border-foreground` outline). A
                    // consumer that wraps the Avatar in a real button owns its
                    // own hover/focus styling on that wrapper.
                    `bg-background text-foreground border-2 border-border flex h-10 w-10 items-center justify-center overflow-hidden rounded-full`,
                    this.props.className
                )}
            >
                {showImage ? (
                    <img
                        src={this.props.imageUrl}
                        alt={this.props.alt ?? userName ?? ``}
                        onError={this.handleError}
                        className={`h-full w-full object-cover`}
                    />
                ) : (
                    <span className={`flex font-bold select-none`}>
                        {userName ? (
                            userName.charAt(0).toUpperCase()
                        ) : (
                            <Skeleton className={`h-4 w-4`} />
                        )}
                    </span>
                )}
            </div>
        );
    };
}
