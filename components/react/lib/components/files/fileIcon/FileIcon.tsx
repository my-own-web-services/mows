import { File } from "lucide-react";
import { PureComponent, type CSSProperties } from "react";
import { getIconForFilePath, type MaterialIcon } from "vscode-material-icons";
import { cn } from "../../../lib/utils";

// ---------------------------------------------------------------------------
// Lazy-load the ~1.4 MB icon-URL map exactly once per page load.
//
// The previous static import caused every FileIcon consumer to eagerly pull
// 274 KB gzip (all 910 vscode-material-icons SVGs as data-URLs) even before
// rendering a single icon.  A module-level dynamic import code-splits the map
// into a separate async chunk that is fetched when THIS module is first
// evaluated (i.e. when a consumer first imports FileIcon, not on first mount),
// so the initial bundle parse is no longer blocked. One shared promise is
// reused across all instances so the network round-trip only happens once.
//
// For the published library build the data-URLs are still baked into the
// prebuilt JS, meaning consumers don't need to serve any extra assets.
// ---------------------------------------------------------------------------
let _iconUrlMapCache: Record<string, string> | null = null;

// Kick off the import as soon as this module is first loaded so the map is
// already in-flight by the time the first component mounts.
const _iconUrlMapReady: Promise<Record<string, string>> = import(
    `virtual:mows-file-icons`
).then((m: { iconUrlMap: Record<string, string> }) => {
    _iconUrlMapCache = m.iconUrlMap;
    return _iconUrlMapCache;
});

const lookupIconUrl = (
    iconName: MaterialIcon,
    map: Record<string, string> | null
): string | null => (map ? (map[iconName] ?? null) : null);

interface FileIconProps {
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly fileName: string;
    readonly size?: number;
    /**
     * Accessible label for the icon image. When omitted the icon is treated as
     * purely decorative (`alt=""` + `aria-hidden`) — this is the correct
     * default when the icon sits next to a visible file name so screen readers
     * do not announce the name twice. Pass a value only for standalone uses
     * where the icon is the sole affordance (e.g. a grid with no visible label).
     */
    readonly alt?: string;
}

interface FileIconState {
    readonly imageFailed: boolean;
    readonly iconUrlMap: Record<string, string> | null;
}

export default class FileIcon extends PureComponent<FileIconProps, FileIconState> {
    private _mounted = false;

    constructor(props: FileIconProps) {
        super(props);
        // If the map is already cached (e.g. a second FileIcon instance created
        // after the first mount resolved the import), use it straight away so
        // no async work is needed and the icon renders on the first paint.
        this.state = { imageFailed: false, iconUrlMap: _iconUrlMapCache };
    }

    componentDidMount = () => {
        this._mounted = true;
        if (!_iconUrlMapCache) {
            _iconUrlMapReady
                .then((map) => {
                    if (this._mounted) {
                        this.setState({ iconUrlMap: map });
                    }
                })
                .catch(() => {
                    // Network or parse failure: stay on the lucide fallback icon.
                });
        }
    };

    componentWillUnmount = () => {
        this._mounted = false;
    };

    componentDidUpdate = (previousProps: FileIconProps) => {
        if (previousProps.fileName !== this.props.fileName && this.state.imageFailed) {
            this.setState({ imageFailed: false });
        }
    };

    render = () => {
        const { className, style, size = 24, fileName, alt } = this.props;
        const iconUrl = lookupIconUrl(
            getIconForFilePath(fileName),
            this.state.iconUrlMap
        );

        // When no `alt` is provided the icon is decorative — it sits next to
        // a visible file name and announcing it would cause screen readers to
        // read the name twice ("report.pdf file icon, report.pdf"). Using
        // alt="" and aria-hidden suppresses both the <img> and the lucide SVG.
        const effectiveAlt = alt ?? ``;
        const decorative = !alt;

        if (!iconUrl || this.state.imageFailed) {
            return (
                <div
                    style={{ ...style, width: size, height: size }}
                    className={cn(`FileIcon flex items-center justify-center rounded`, className)}
                >
                    <File
                        size={size}
                        className={`text-muted-foreground`}
                        aria-hidden={decorative}
                        aria-label={decorative ? undefined : effectiveAlt}
                    />
                </div>
            );
        }

        return (
            <div style={{ ...style }} className={cn(`FileIcon`, className)}>
                <img
                    src={iconUrl}
                    alt={effectiveAlt}
                    width={size}
                    height={size}
                    className={`object-contain`}
                    onError={() => this.setState({ imageFailed: true })}
                />
            </div>
        );
    };
}
