import * as React from "react";
import CodeViewer from "../../../lib/components/code/codeViewer/CodeViewer";
import ExpandableCode from "../../../lib/components/code/expandableCode/ExpandableCode";
import { type PageIndexItem } from "../../../lib/components/navigation/pageIndex/PageIndex";
import { MowsContext } from "../../../lib/lib/mowsContext/MowsContext";
import { CommandBlock } from "../harness/docPage/CommandBlock";
import { ExampleCard } from "../harness/ExampleCard";
import {
    BehaviourList,
    type BehaviourEntry,
    DocPage,
    DocSection,
    DocSubsection,
    InstallationTabs,
    ManualStep,
    ManualSteps,
    PropTable,
    type PropRow
} from "../harness/docPage";
import { videoViewerExampleById } from "./index";

const ANCHOR = {
    installation: `installation`,
    usage: `usage`,
    composition: `composition`,
    examples: `examples`,
    default: `examples-default`,
    dash: `examples-dash`,
    hls: `examples-hls`,
    chapters: `examples-chapters`,
    controls: `examples-controls`,
    gestures: `examples-gestures`,
    swipeFullscreen: `examples-swipe-fullscreen`,
    persistentProgress: `examples-persistent-progress`,
    autoplayNext: `examples-autoplay-next`,
    playerActions: `examples-player-actions`,
    rtl: `rtl`,
    definedBehaviour: `defined-behaviour`,
    apiReference: `api-reference`
} as const;

const PACKAGE_INSTALL = `add @my-own-web-services/react-components shaka-player`;

const USAGE_SNIPPET = `import VideoViewer from "@my-own-web-services/react-components/components/files/fileViewer/formats/videoViewer/VideoViewer";

<VideoViewer
    src="https://example.com/video.mp4"
    mimeType="video/mp4"
    name="My clip"
/>`;

const COMPOSITION_SNIPPET = `// VideoViewer is the format dispatched by <FileViewer> for any video/* mime
// type or DASH/HLS manifest. Typical usage is via <FileViewer>, which lazy-
// loads VideoViewer behind a Suspense boundary so non-video callers don't
// pay the ~256 kB shaka-player cost.

<FileViewer
    src={resolveVideoUrl(file)}
    mimeType={file.mimeType}
    name={file.name}
/>

// Direct usage works too — render it inside a sized container.
<div className="aspect-video w-full max-w-3xl">
    <VideoViewer src={src} mimeType="application/dash+xml" name="Stream" />
</div>`;

const VIDEO_VIEWER_PROPS: PropRow[] = [
    {
        name: `src`,
        type: `string`,
        default: `(required)`,
        description: `Resolved URL of a video file or DASH/HLS manifest.`
    },
    {
        name: `mimeType`,
        type: `string`,
        default: `(required)`,
        description: `Drives behaviour and is rendered into the aria-label. video/*, application/dash+xml, application/vnd.apple.mpegurl, …`
    },
    {
        name: `name`,
        type: `string`,
        default: `—`,
        description: `Surface name; used as the wrapper's aria-label.`
    },
    {
        name: `autoplay`,
        type: `boolean`,
        default: `false`,
        description: `Pair with muted for muted-autoplay friendliness on Chrome/Safari.`
    },
    {
        name: `muted`,
        type: `boolean`,
        default: `false`,
        description: `Initial muted state.`
    },
    {
        name: `loop`,
        type: `boolean`,
        default: `false`,
        description: `Loop playback when the clip ends.`
    },
    {
        name: `poster`,
        type: `string`,
        default: `—`,
        description: `Forwarded to <video poster>.`
    },
    {
        name: `chapters`,
        type: `ReadonlyArray<Chapter>`,
        default: `—`,
        description: `YouTube-style chapters — tick marks on the seek bar, chapter title in the hover/drag tooltip. Sorted by startTime before rendering.`
    },
    {
        name: `gestures`,
        type: `boolean`,
        default: `false`,
        description: `Touch gesture layer: single tap toggles controls after a ~250 ms disambiguation delay; double-tap on the outer thirds seeks ±10 s with 10/20/30… accumulation inside an ~800 ms window plus an ephemeral indicator. Touch-only.`
    },
    {
        name: `persistentProgress`,
        type: `boolean`,
        default: `false`,
        description: `Slim floating position + buffered bar visible while controls are hidden; tapping it reveals the controls (whose seek row then takes over).`
    },
    {
        name: `swipeFullscreen`,
        type: `boolean`,
        default: `false`,
        description: `Swipe up enters fullscreen and best-effort locks landscape (Screen Orientation API); swipe down exits only this player's fullscreen. No effect for mouse pointers.`
    },
    {
        name: `autoplayNext`,
        type: `boolean`,
        default: `false`,
        description: `Controlled autoplay-next flag shown by the switch in the control cluster (rendered only with onAutoplayNextChange). Persistence is the consumer's job.`
    },
    {
        name: `onAutoplayNextChange`,
        type: `(enabled: boolean) => void`,
        default: `—`,
        description: `Presence gates the autoplay switch; receives each requested new state so the parent can persist and feed it back via autoplayNext.`
    },
    {
        name: `onEnded`,
        type: `() => void`,
        default: `—`,
        description: `Fired from the underlying video's ended event.`
    },
    {
        name: `actions`,
        type: `ReactNode`,
        default: `—`,
        description: `Extra icon-button slot at the head of the top-right control cluster (e.g. an info/metadata button).`
    },
    {
        name: `strings`,
        type: `Partial<VideoViewerStrings>`,
        default: `—`,
        description: `Override built-in English labels (aria + tooltips).`
    },
    {
        name: `className`,
        type: `string`,
        default: `—`,
        description: `Extra classes on the wrapper <div>.`
    },
    {
        name: `style`,
        type: `CSSProperties`,
        default: `—`,
        description: `Extra inline styles on the wrapper <div>.`
    }
];

const useDocStrings = () => {
    const mowsContext = React.useContext(MowsContext);
    if (!mowsContext) {
        throw new Error(`<VideoViewerDocPage> must be rendered inside <MowsProvider>`);
    }
    return mowsContext.t.example.examples.videoViewer;
};

type VideoViewerStrings = ReturnType<typeof useDocStrings>;

const buildIndexItems = (t: VideoViewerStrings): PageIndexItem[] => {
    const doc = t.doc;
    return [
        { id: ANCHOR.installation, label: doc.installation.title },
        {
            id: ANCHOR.examples,
            label: doc.examples.title,
            children: [
                { id: ANCHOR.default, label: doc.examples.default.title },
                { id: ANCHOR.dash, label: doc.examples.dash.title },
                { id: ANCHOR.hls, label: doc.examples.hls.title },
                { id: ANCHOR.chapters, label: doc.examples.chapters.title },
                { id: ANCHOR.controls, label: doc.examples.controls.title },
                { id: ANCHOR.gestures, label: doc.examples.gestures.title },
                { id: ANCHOR.swipeFullscreen, label: doc.examples.swipeFullscreen.title },
                { id: ANCHOR.persistentProgress, label: doc.examples.persistentProgress.title },
                { id: ANCHOR.autoplayNext, label: doc.examples.autoplayNext.title },
                { id: ANCHOR.playerActions, label: doc.examples.playerActions.title }
            ]
        },
        { id: ANCHOR.usage, label: doc.usage.title },
        { id: ANCHOR.composition, label: doc.composition.title },
        { id: ANCHOR.rtl, label: doc.rtl.title },
        { id: ANCHOR.definedBehaviour, label: doc.definedBehaviour.title },
        { id: ANCHOR.apiReference, label: doc.apiReference.title }
    ];
};

const COMPONENT_TEST_FILE = `lib/components/files/fileViewer/formats/videoViewer/VideoViewer.test.tsx`;
const DISPATCH_TEST_FILE = `lib/components/files/fileViewer/FileViewer.test.tsx`;
const MIMETYPE_TEST_FILE = `lib/components/files/fileViewer/formats/videoViewer/mimeType.test.ts`;
const KEYBOARD_TEST_FILE = `lib/components/files/fileViewer/formats/videoViewer/keyboard.test.ts`;
const GESTURES_TEST_FILE = `lib/components/files/fileViewer/formats/videoViewer/gestures.test.ts`;
const CONTROLBAR_TEST_FILE = `lib/components/files/fileViewer/formats/videoViewer/ControlBar.test.tsx`;

const buildBehaviourEntries = (
    statements: VideoViewerStrings[`doc`][`definedBehaviour`][`statements`]
): BehaviourEntry[] => [
    {
        statement: statements.dispatchByMime,
        testFile: DISPATCH_TEST_FILE,
        testName: `renders VideoViewer for any video/* mime type`,
        testLine: 48
    },
    {
        statement: statements.dispatchManifest,
        testFile: DISPATCH_TEST_FILE,
        testName: `renders VideoViewer for DASH and HLS manifest mime types`,
        testLine: 56
    },
    {
        statement: statements.recognisesManifests,
        testFile: MIMETYPE_TEST_FILE,
        testName: `is true for video/* or any streaming manifest`,
        testLine: 39
    },
    {
        statement: statements.constructsOnePlayer,
        testFile: COMPONENT_TEST_FILE,
        testName: `installs Shaka polyfills and constructs one Player per mount`,
        testLine: 89
    },
    {
        statement: statements.nativeFallback,
        testFile: COMPONENT_TEST_FILE,
        testName: `uses native <video controls> when Shaka is not supported`,
        testLine: 102
    },
    {
        statement: statements.reusesOnSrcChange,
        testFile: COMPONENT_TEST_FILE,
        testName: `re-uses the same Player when src changes and calls load() again`,
        testLine: 116
    },
    {
        statement: statements.cleansUpOnUnmount,
        testFile: COMPONENT_TEST_FILE,
        testName: `destroys the Player on unmount`,
        testLine: 136
    },
    {
        statement: statements.keyboardTogglePlay,
        testFile: KEYBOARD_TEST_FILE,
        testName: `maps space and k to togglePlay`,
        testLine: 14
    },
    {
        statement: statements.keyboardModifierGuard,
        testFile: KEYBOARD_TEST_FILE,
        testName: `returns null when modifier keys are held (browser shortcuts win)`,
        testLine: 45
    },
    {
        statement: statements.gestureSingleTapToggle,
        testFile: COMPONENT_TEST_FILE,
        testName: `toggles control visibility after the disambiguation delay on single tap`,
        testLine: 380
    },
    {
        statement: statements.gestureDoubleTapAccumulate,
        testFile: COMPONENT_TEST_FILE,
        testName: `accumulates consecutive double taps +10/+20/+30 with an ephemeral indicator`,
        testLine: 469
    },
    {
        statement: statements.gestureBurstResetWindow,
        testFile: GESTURES_TEST_FILE,
        testName: `expires the burst after the reset window and restarts with a single tap`,
        testLine: 97
    },
    {
        statement: statements.gestureSeekKeepsControlsHidden,
        testFile: COMPONENT_TEST_FILE,
        testName: `gesture seeks do not re-arm or reset the control auto-hide timer`,
        testLine: 526
    },
    {
        statement: statements.persistentProgressReveal,
        testFile: COMPONENT_TEST_FILE,
        testName: `reveals the controls when the collapsed bar is tapped`,
        testLine: 858
    },
    {
        statement: statements.persistentProgressSyncsBuffered,
        testFile: COMPONENT_TEST_FILE,
        testName: `syncs position and buffered extent from timeupdate / progress events`,
        testLine: 889
    },
    {
        statement: statements.swipeFullscreenEnterLandscape,
        testFile: COMPONENT_TEST_FILE,
        testName: `swipe up enters fullscreen and attempts a landscape lock`,
        testLine: 634
    },
    {
        statement: statements.swipeFullscreenExitOwnOnly,
        testFile: COMPONENT_TEST_FILE,
        testName: `swipe down exits OUR fullscreen but not another element's`,
        testLine: 663
    },
    {
        statement: statements.autoplaySwitchOnlyWithCallback,
        testFile: CONTROLBAR_TEST_FILE,
        testName: `omits the autoplay switch when onAutoplayNextChange is not provided`,
        testLine: 502
    },
    {
        statement: statements.autoplayControlledRoundtrip,
        testFile: CONTROLBAR_TEST_FILE,
        testName: `renders the autoplay switch only when the callback is provided and round-trips controlled state`,
        testLine: 527
    },
    {
        statement: statements.onEndedFires,
        testFile: COMPONENT_TEST_FILE,
        testName: `fires onEnded when the underlying video ends`,
        testLine: 978
    },
    {
        statement: statements.actionsSlotRendered,
        testFile: COMPONENT_TEST_FILE,
        testName: `renders injected action buttons inside the control cluster`,
        testLine: 995
    }
];

export const VideoViewerDocPage = () => {
    const t = useDocStrings();
    const doc = t.doc;
    const indexItems = React.useMemo(() => buildIndexItems(t), [t]);
    const behaviourEntries = React.useMemo(
        () => buildBehaviourEntries(doc.definedBehaviour.statements),
        [doc.definedBehaviour.statements]
    );

    return (
        <DocPage indexItems={indexItems}>
            <DocSection id={ANCHOR.installation} title={doc.installation.title}>
                <InstallationTabs
                    commandTabLabel={doc.installation.commandTab}
                    manualTabLabel={doc.installation.manualTab}
                    command={PACKAGE_INSTALL}
                    manual={
                        <ManualSteps>
                            <ManualStep stepNumber={1}>
                                <p className={`text-sm`}>{doc.installation.manualStep1}</p>
                                <CommandBlock command={PACKAGE_INSTALL} />
                            </ManualStep>
                            <ManualStep stepNumber={2}>
                                <p className={`text-sm`}>{doc.installation.manualStep2}</p>
                                <ExpandableCode>
                                    <CodeViewer
                                        code={USAGE_SNIPPET}
                                        language={`tsx`}
                                        fitContent
                                    />
                                </ExpandableCode>
                            </ManualStep>
                            <ManualStep stepNumber={3} isLast>
                                <p className={`text-sm`}>{doc.installation.manualStep3}</p>
                            </ManualStep>
                        </ManualSteps>
                    }
                />
            </DocSection>

            <DocSection id={ANCHOR.examples} title={doc.examples.title}>
                <div className={`flex flex-col gap-10`}>
                    <DocSubsection
                        id={ANCHOR.default}
                        title={doc.examples.default.title}
                        description={doc.examples.default.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`default`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.dash}
                        title={doc.examples.dash.title}
                        description={doc.examples.dash.description}
                    >
                        <ExampleCard example={videoViewerExampleById(`dash`)} hideHeader />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.hls}
                        title={doc.examples.hls.title}
                        description={doc.examples.hls.description}
                    >
                        <ExampleCard example={videoViewerExampleById(`hls`)} hideHeader />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.chapters}
                        title={doc.examples.chapters.title}
                        description={doc.examples.chapters.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`chapters`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.controls}
                        title={doc.examples.controls.title}
                        description={doc.examples.controls.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`controls`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.gestures}
                        title={doc.examples.gestures.title}
                        description={doc.examples.gestures.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`gestures`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.swipeFullscreen}
                        title={doc.examples.swipeFullscreen.title}
                        description={doc.examples.swipeFullscreen.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`swipeFullscreen`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.persistentProgress}
                        title={doc.examples.persistentProgress.title}
                        description={doc.examples.persistentProgress.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`persistentProgress`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.autoplayNext}
                        title={doc.examples.autoplayNext.title}
                        description={doc.examples.autoplayNext.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`autoplayNext`)}
                            hideHeader
                        />
                    </DocSubsection>
                    <DocSubsection
                        id={ANCHOR.playerActions}
                        title={doc.examples.playerActions.title}
                        description={doc.examples.playerActions.description}
                    >
                        <ExampleCard
                            example={videoViewerExampleById(`playerActions`)}
                            hideHeader
                        />
                    </DocSubsection>
                </div>
            </DocSection>

            <DocSection
                id={ANCHOR.usage}
                title={doc.usage.title}
                description={doc.usage.body}
            >
                <ExpandableCode>
                    <CodeViewer code={USAGE_SNIPPET} language={`tsx`} fitContent />
                </ExpandableCode>
            </DocSection>

            <DocSection
                id={ANCHOR.composition}
                title={doc.composition.title}
                description={doc.composition.body}
            >
                <ExpandableCode>
                    <CodeViewer code={COMPOSITION_SNIPPET} language={`tsx`} fitContent />
                </ExpandableCode>
            </DocSection>

            <DocSection
                id={ANCHOR.rtl}
                title={doc.rtl.title}
                description={doc.rtl.body}
            />

            <DocSection
                id={ANCHOR.definedBehaviour}
                title={doc.definedBehaviour.title}
                description={doc.definedBehaviour.intro}
            >
                <BehaviourList
                    entries={behaviourEntries}
                    verifiedByLabel={doc.definedBehaviour.verifiedBy}
                />
            </DocSection>

            <DocSection
                id={ANCHOR.apiReference}
                title={doc.apiReference.title}
                description={doc.apiReference.intro}
            >
                <PropTable heading={`<VideoViewer>`} rows={VIDEO_VIEWER_PROPS} />
            </DocSection>
        </DocPage>
    );
};

export default VideoViewerDocPage;
