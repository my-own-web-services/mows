import { useState } from "react";
import VideoViewer from "../../../lib/components/files/fileViewer/formats/videoViewer/VideoViewer";
import { Button } from "../../../lib/components/ui/button";
import { Info, X } from "lucide-react";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

// Sintel trailer, single-bitrate H.264 MP4 (CORS-enabled Shaka demo asset).
const SRC = `https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/v-0480p-1000k-libx264.mp4`;
const MIME = `video/mp4`;

const Example = () => {
    // The `actions` slot accepts any ReactNode — here an info button that
    // toggles a metadata overlay rendered by the consumer on top of the
    // player. The slot is the integration point for app-specific controls
    // (media-server metadata, queue, cast…).
    const [showInfo, setShowInfo] = useState(false);
    useExampleState({ showInfo });
    return (
        <div className={`relative aspect-video w-full max-w-3xl overflow-hidden rounded-md border`}>
            <VideoViewer
                src={SRC}
                mimeType={MIME}
                name={`Sintel`}
                actions={
                    <Button
                        variant={`ghost`}
                        size={`icon-sm`}
                        aria-label={`Media info`}
                        aria-pressed={showInfo}
                        onClick={() => setShowInfo((v) => !v)}
                        className={`text-white hover:bg-white/15 hover:text-white`}
                    >
                        <Info />
                    </Button>
                }
            />
            {showInfo && (
                <div
                    role={`status`}
                    className={`absolute top-3 end-3 max-w-64 rounded-md border border-white/20 bg-black/80 p-3 text-start text-white shadow-lg`}
                >
                    <div className={`flex items-start justify-between gap-2`}>
                        <span className={`truncate text-sm font-semibold`} title={`Sintel`}>
                            Sintel
                        </span>
                        <Button
                            variant={`ghost`}
                            size={`icon-xs`}
                            aria-label={`Close media info`}
                            onClick={() => setShowInfo(false)}
                            className={`text-white hover:bg-white/15 hover:text-white`}
                        >
                            <X />
                        </Button>
                    </div>
                    <p className={`mt-1 truncate text-xs text-white/70`}>{MIME}</p>
                    <p className={`mt-1 line-clamp-2 text-xs text-white/70`}>
                        Blender Foundation — Durian open movie project.
                    </p>
                </div>
            )}
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.videoViewer.playerActions,
    Example
};

export default module;
