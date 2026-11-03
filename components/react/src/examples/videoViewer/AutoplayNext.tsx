import { useRef, useState } from "react";
import VideoViewer from "../../../lib/components/files/fileViewer/formats/videoViewer/VideoViewer";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

// Sintel trailer, single-bitrate H.264 MP4 (CORS-enabled Shaka demo asset).
const SRC = `https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/v-0480p-1000k-libx264.mp4`;
const MIME = `video/mp4`;

const Example = () => {
    // The switch is CONTROLLED: the parent owns the state and persists it
    // (in a real app this is where a server round-trip would go). When
    // enabled, ending the clip jumps back to the start so the behaviour is
    // visible in the demo.
    const viewerRef = useRef<VideoViewer | null>(null);
    const [autoplayNext, setAutoplayNext] = useState(false);
    useExampleState({ autoplayNext });
    return (
        <div className={`flex w-full max-w-3xl flex-col gap-2`}>
            <div className={`aspect-video w-full overflow-hidden rounded-md border`}>
                <VideoViewer
                    ref={viewerRef}
                    src={SRC}
                    mimeType={MIME}
                    name={`Sintel`}
                    autoplayNext={autoplayNext}
                    onAutoplayNextChange={(enabled) => {
                        setAutoplayNext(enabled);
                        if (enabled) {
                            // Demo stand-in for queueing the next episode.
                            viewerRef.current?.seekTo(0);
                        }
                    }}
                />
            </div>
            <p className={`text-xs text-muted-foreground`}>
                {autoplayNext ? `on` : `off`} — flip the switch inside the player controls.
            </p>
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.videoViewer.autoplayNext,
    Example
};

export default module;
