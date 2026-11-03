export { default as ActionDisplay } from "./components/actions/actionDisplay/ActionDisplay";
export { default as KeyboardShortcutEditor } from "./components/actions/keyboardShortcutEditor/KeyboardShortcutEditor";
export {
    default as KeyComboDisplay,
    MAC_MODIFIER_DIFFERENCES,
    type MacModifierDifference
} from "./components/actions/keyComboDisplay/KeyComboDisplay";
export {
    default as KeyComboRecorder,
    type KeyComboRecorderProps
} from "./components/actions/keyComboRecorder/KeyComboRecorder";

export { default as CommandPalette } from "./components/appShell/commandPalette/CommandPalette";
export { default as DevToolsPanel } from "./components/appShell/devTools/DevToolsPanel";
export type { DevToolsConfig, DevToolsRunnable } from "./lib/mowsContext/devTools";
export { default as GlobalContextMenu } from "./components/appShell/globalContextMenu/GlobalContextMenu";
export { default as HistoryPanel } from "./components/appShell/historyPanel/HistoryPanel";
export { default as ModalHandler } from "./components/appShell/modalHandler/ModalHandler";
export type { ModalEntry } from "./components/appShell/modalHandler/ModalHandler";
export {
    requestConfirm,
    requestAlert,
    requestPrompt
} from "./components/appShell/modalHandler/imperativeRequests";
export {
    default as PrimaryMenu,
    type PrimaryMenuPosition,
    type PrimaryMenuProps,
    type PrimaryMenuUser
} from "./components/appShell/primaryMenu/PrimaryMenu";

export {
    default as ErrorBoundary,
    type ErrorBoundaryProps
} from "./components/utils/errorBoundary/ErrorBoundary";

export { default as CodeThemePicker } from "./components/code/codeThemePicker/CodeThemePicker";
export {
    default as CodeViewer,
    type CodeViewerLanguage,
    type CodeViewerProps
} from "./components/code/codeViewer/CodeViewer";
export {
    default as ExpandableCode,
    type ExpandableCodeProps
} from "./components/code/expandableCode/ExpandableCode";
export {
    default as CodeSnippet,
    type CodeSnippetProps
} from "./components/code/codeSnippet/CodeSnippet";

export {
    default as ConsoleManager,
    type ConsoleManagerProps,
    type ConsoleType,
    type InitialTab as ConsoleManagerInitialTab
} from "./components/console/consoleManager/ConsoleManager";
export {
    default as LogView,
    type LogViewProps
} from "./components/console/logView/LogView";
export {
    default as MachineMonitor,
    DEFAULT_MACHINE_MONITOR_LABELS,
    DEFAULT_MACHINE_MONITOR_LOADING_LABEL,
    type MachineMonitorHandle,
    type MachineMonitorLabels,
    type MachineMonitorProps
} from "./components/console/machineMonitor/MachineMonitor";
export {
    default as Terminal,
    type TerminalHandle,
    type TerminalProps
} from "./components/console/terminal/Terminal";

export { default as DateTimeDisplay } from "./components/dateTime/dateTimeDisplay/DateTimeDisplay";
export {
    default as Duration,
    type DurationProps,
    type DurationPart,
    type DurationUnit,
    type DurationVariant
} from "./components/dateTime/duration/Duration";
export {
    DURATION_UNITS,
    DURATION_VARIANTS,
    formatDuration,
    formatDurationParts,
    splitDuration
} from "./components/dateTime/duration/format";
export {
    default as DateTimePicker,
    type DateTimePickerProps
} from "./components/dateTime/dateTimePicker/DateTimePicker";
export {
    default as DatePicker,
    type DatePickerProps
} from "./components/dateTime/datePicker/DatePicker";
export {
    useDatePicker,
    type DatePickerInputError,
    type UseDatePickerOptions,
    type UseDatePickerReturn
} from "./components/dateTime/datePicker/useDatePicker";
export {
    default as DateTimeInput,
    type DateTimeInputProps
} from "./components/dateTime/dateTimePicker/DateTimeInput";
export {
    default as TimePicker,
    type TimePickerProps
} from "./components/dateTime/dateTimePicker/TimePicker";
export {
    default as TimezoneSelector,
    type TimezoneSelectorProps
} from "./components/dateTime/dateTimePicker/TimezoneSelector";
export {
    useDateTimePicker,
    type DateTimePickerInputError,
    type UseDateTimePickerOptions,
    type UseDateTimePickerReturn
} from "./components/dateTime/dateTimePicker/useDateTimePicker";
export {
    default as DateTimeRangePicker,
    type DateTimeRangePickerProps
} from "./components/dateTime/dateTimeRangePicker/DateTimeRangePicker";
export {
    useDateTimeRangePicker,
    type DateTimeRange,
    type DateTimeRangeInputError,
    type UseDateTimeRangePickerOptions,
    type UseDateTimeRangePickerReturn
} from "./components/dateTime/dateTimeRangePicker/useDateTimeRangePicker";
export {
    default as Scheduler,
    type SchedulerProps
} from "./components/dateTime/scheduler/Scheduler";
export {
    useScheduler,
    type UseSchedulerOptions,
    type UseSchedulerReturn
} from "./components/dateTime/scheduler/useScheduler";
export type {
    MoveChange,
    ScheduleItem,
    SchedulerView,
    SlotInfo,
    WeekStart
} from "./components/dateTime/scheduler/types";
export {
    default as FloorplanEditor,
    type FloorplanEditorProps
} from "./components/editor/floorplanEditor/FloorplanEditor";
export type {
    BackgroundImage,
    CustomElement,
    CustomElementDefinition,
    CustomElementField,
    DoorElement,
    FixtureElement,
    FloorplanChange,
    FloorplanDocument,
    FloorplanElement,
    FloorplanElementKind,
    FloorplanLevel,
    OpeningElement,
    StairsElement,
    Vec2 as FloorplanVec2,
    WallAnchor,
    WallElement,
    WindowElement,
    ZoneElement
} from "./components/editor/floorplanEditor/types";
export {
    applyCommand as applyFloorplanCommand,
    buildRemoveElements as buildFloorplanRemoveElements,
    invertCommand as invertFloorplanCommand,
    type FloorplanCommand
} from "./components/editor/floorplanEditor/commands";
export {
    cloneElements as cloneFloorplanElements,
    createDocument as createFloorplanDocument,
    createLevel as createFloorplanLevel,
    newId as newFloorplanId,
    normalizeDocument as normalizeFloorplanDocument,
    roundM as roundFloorplanMetres
} from "./components/editor/floorplanEditor/document";
export {
    computeWallSolidRuns,
    findNearestWall,
    getOpeningPlacement,
    projectPointToWall,
    type OpeningPlacement,
    type WallRun
} from "./components/editor/floorplanEditor/geometry/wallGeometry";
export {
    Timeline,
    type TimelineEvent,
    type TimelineLabels,
    type TimelineProps,
    type TimelineRange,
    type TimelineStatus
} from "./components/input/timeline/Timeline";

export {
    default as OpeningHours,
    type OpeningHoursProps
} from "./components/dateTime/openingHours/OpeningHours";
export {
    DEFAULT_OPENING_HOURS_STRINGS,
    buildOpeningHoursStatus,
    buildOpeningHoursWeek,
    parseOsmOpeningHours,
    parseOsmOpeningHoursSchedule
} from "./components/dateTime/openingHours/parse";
export type {
    OpeningHoursDay,
    OpeningHoursInterval,
    OpeningHoursSchedule,
    OpeningHoursStatus,
    OpeningHoursStrings,
    OpeningHoursTone,
    OpeningHoursVariant,
    OpeningHoursWeek
} from "./components/dateTime/openingHours/types";

export {
    default as NodeEditor
} from "./components/editor/nodeEditor/NodeEditor";
export { default as TypedHandle, type TypedHandleProps } from "./components/editor/nodeEditor/TypedHandle";
export { default as TypedNode } from "./components/editor/nodeEditor/TypedNode";
export type {
    NodeEditorProps,
    PortDefinition,
    PortType,
    TypedNodeData,
    TypedNode as TypedNodeType
} from "./components/editor/nodeEditor/types";

export {
    default as AudioPlayer,
    type AudioPlayerHandle,
    type AudioPlayerProps
} from "./components/files/audioPlayer/AudioPlayer";
export {
    default as AudioWaveform,
    type WaveformProps as AudioWaveformProps
} from "./components/files/audioPlayer/Waveform";
export {
    AUDIO_PLAYBACK_RATES,
    DEFAULT_AUDIO_PLAYER_STRINGS,
    formatAudioTimestamp,
    type AudioPlayerStrings,
    type AudioPlayerVariant
} from "./components/files/audioPlayer/types";

export {
    default as PlaybackRateControl,
    DEFAULT_PLAYBACK_RATES,
    DEFAULT_PLAYBACK_RATE_CONTROL_STRINGS,
    DEFAULT_RATE_MAX,
    DEFAULT_RATE_MIN,
    DEFAULT_RATE_STEP,
    clampPlaybackRate,
    formatPlaybackRate,
    type PlaybackRateControlProps,
    type PlaybackRateControlStrings
} from "./components/files/playbackRateControl/PlaybackRateControl";

export { default as FileIcon } from "./components/files/fileIcon/FileIcon";

export {
    default as Lyrics,
    type LyricsProps
} from "./components/files/lyrics/Lyrics";
export {
    DEFAULT_LYRICS_STRINGS,
    findActiveLineIndex,
    findActiveWordIndex,
    parseLrc,
    type LyricsLine,
    type LyricsMetadata,
    type LyricsStrings,
    type LyricsVariant,
    type LyricsWord,
    type ParsedLyrics
} from "./components/files/lyrics/types";

export {
    default as FileViewer,
    type FileViewerProps
} from "./components/files/fileViewer/FileViewer";
export {
    default as ImageViewer,
    type ImageViewerProps
} from "./components/files/fileViewer/formats/imageViewer/ImageViewer";
export {
    default as Image360Viewer,
    type Image360ViewerProps,
    type Image360ViewerMarker
} from "./components/files/fileViewer/formats/image360Viewer/Image360Viewer";
export {
    default as VideoViewer,
    type VideoViewerProps
} from "./components/files/fileViewer/formats/videoViewer/VideoViewer";

export { default as Avatar } from "./components/identity/avatar/Avatar";

export {
    default as IconBadge,
    type IconBadgeProps,
    type IconBadgePosition
} from "./components/display/iconBadge/IconBadge";
export {
    ShareDialog,
    SENTINEL_UUID,
    type ShareDialogProps,
    type ShareDialogStrings
} from "./components/identity/shareDialog";
export type {
    ShareActionOption,
    ShareDialogSubmit,
    ShareEffect,
    ShareSubjectKind,
    ShareSubjectOption
} from "./components/identity/shareDialog";

export { default as ButtonSelect } from "./components/input/buttonSelect/ButtonSelect";
export {
    default as ColorCurves,
    DEFAULT_COLOR_CURVES_STRINGS,
    type ColorCurvesProps,
    type ColorCurvesStrings
} from "./components/input/colorCurves/ColorCurves";
export {
    applyColorCurvesToImageData,
    computeColorCurvesHistogram,
    COLOR_CURVES_CHANNELS,
    DEFAULT_COLOR_CURVES_VALUE,
    type ColorCurvesChannel,
    type ColorCurvesHistogram,
    type ColorCurvesValue
} from "./components/input/colorCurves/applyCurves";
export {
    buildCurveLUT,
    IDENTITY_CURVE,
    isIdentityCurve,
    LUT_SIZE,
    normaliseCurvePoints,
    sampleCurve,
    type ColorCurvePoint
} from "./components/input/colorCurves/curveMath";
export {
    type ImageEdits,
    type CensorRegion,
    type BrushStroke,
    type HealSpot,
    type CropRect,
    type RegionPivot,
    type CurvesValue
} from "./components/input/imageEditor/types";
export {
    DEFAULT_IMAGE_EDITOR_STRINGS,
    type ImageEditorStrings
} from "./components/input/imageEditor/strings";
// Only the image-data-level entry points a consumer would plausibly reuse
// (auto-straighten detection + a full-adjustment pass over an ImageData) are
// public. The pixel-level primitives (`fillBlackRect`, `boxBlurRect`,
// `blurRadiusPx`, `revealSpotsHighPass`, `coverScaleForRotation`,
// `applyCensorRegion`, `applyBrushStroke`, `applyHealSpot`, `BLUR_MAX_FRAC`,
// `BLUR_DEFAULT_STRENGTH`, …) stay module-internal: they are undocumented
// implementation details of the editor and should not become frozen API.
export {
    applyAdjustmentsToImageData,
    computeAutoStraightenAngle
} from "./components/input/imageEditor/imageEditHelpers";
export {
    renderEditedCanvas,
    renderEditedBlob,
    cropToCanvas,
    downloadEditedImage,
    type RenderEdits,
    type RenderCrop,
    type RenderSource
} from "./components/input/imageEditor/renderEdits";
// Neutral names: these convert between the `{x,y}`-point curve shape used by
// `ColorCurves` and the flat `number[][]` array shape — no app-specific wire
// format is implied. (Legacy names were `apiCurvesToMows` / `mowsCurvesToApi`.)
export {
    curvesFromArrays,
    curvesToArrays
} from "./components/input/imageEditor/curves";
export {
    default as ImageEditor,
    type ImageEditorProps
} from "./components/input/imageEditor/ImageEditor";
export { default as CopyValueButton } from "./components/input/copyValueButton/CopyValueButton";
export {
    default as InlineEdit,
    type InlineEditProps
} from "./components/input/inlineEdit/InlineEdit";
export {
    default as NumberInput,
    type NumberInputProps
} from "./components/input/numberInput/NumberInput";
export {
    SliderField,
    type SliderFieldProps
} from "./components/input/sliderField/SliderField";
export {
    default as LocationPicker,
    type LocationPickerProps,
    type PickedLocation
} from "./components/input/locationPicker/LocationPicker";
export { default as OptionPicker } from "./components/input/optionPicker/OptionPicker";
export {
    default as SearchInput,
    type SearchInputProps
} from "./components/input/searchInput/SearchInput";
export {
    default as SearchSelectPicker,
    type SearchSelectPickerProps
} from "./components/input/searchSelectPicker/SearchSelectPicker";
export {
    default as StaggeredCheckboxes,
    collectAllIds as staggeredCheckboxesCollectAllIds,
    collectLeafIds as staggeredCheckboxesCollectLeafIds,
    getNodeState as staggeredCheckboxesGetNodeState,
    type StaggeredCheckboxNode,
    type StaggeredCheckboxState,
    type StaggeredCheckboxesProps
} from "./components/input/staggeredCheckboxes/StaggeredCheckboxes";
export {
    default as EmojiPicker,
    type EmojiPickerHandle
} from "./components/input/emojiPicker/EmojiPicker";
export {
    DEFAULT_EMOJI_PICKER_STRINGS,
    type EmojiPickerProps,
    type EmojiPickerStrings
} from "./components/input/emojiPicker/types";
export {
    applySkinTone,
    emojisInCategory,
    searchEmojis,
    EMOJI_CATEGORIES,
    EMOJI_DATA,
    SKIN_TONE_MODIFIERS,
    type EmojiCategoryDefinition,
    type EmojiCategoryId,
    type EmojiEntry,
    type SkinToneIndex
} from "./components/input/emojiPicker/emojiData";

export { default as LanguagePicker } from "./components/settings/languagePicker/LanguagePicker";
export { default as LoggingConfig } from "./components/settings/loggingConfig/LoggingConfig";
export { default as MapStylePicker } from "./components/settings/mapStylePicker/MapStylePicker";
export {
    default as SettingsPanel,
    type SettingsPanelProps
} from "./components/settings/settingsPanel/SettingsPanel";
export { default as ThemePicker } from "./components/settings/themePicker/ThemePicker";

// Exported as `MowsMap`, not `Map`: a named `Map` export shadows the ES
// `Map` constructor for the whole consuming module, so any later
// `new Map<string, T>()` in the same file becomes a type error or a runtime
// attempt to construct a React class. `MowsMap` avoids that collision.
export {
    default as MowsMap,
    type MapProps,
    type MapView
} from "./components/map/Map";
export {
    default as CoordinateLinks,
    type CoordinateLinksProps
} from "./components/map/coordinateLinks/CoordinateLinks";
export {
    BUILTIN_MAP_PROVIDERS,
    DEFAULT_PROVIDER_ORDER,
    resolveProviders,
    type MapProvider,
    type MapProviderId
} from "./components/map/coordinateLinks/providers";
export {
    default as WeatherChip,
    type WeatherChipProps
} from "./components/map/weatherChip/WeatherChip";
export {
    default as WeatherExpandable,
    type WeatherExpandableProps
} from "./components/map/weatherExpandable/WeatherExpandable";
export {
    DEFAULT_WEATHER_EXPANDABLE_STRINGS,
    resolveWeatherEmoji,
    resolveConditionLabel as resolveWeatherExpandableConditionLabel,
    type WeatherExpandableConditionKey,
    type WeatherExpandableData,
    type WeatherExpandableForecastDay,
    type WeatherExpandableIconName,
    type WeatherExpandableStrings
} from "./components/map/weatherExpandable/types";
export {
    DEFAULT_WEATHER_CHIP_STRINGS,
    resolveConditionLabel,
    resolveWeatherIcon,
    type WeatherChipStrings,
    type WeatherConditionKey,
    type WeatherIconName,
    type WeatherMode,
    type WeatherRecord
} from "./components/map/weatherChip/types";

export {
    default as ResourceList,
    type ResourceListProps
} from "./components/list/ResourceList/ResourceList";
export * from "./components/list/ResourceList/ResourceListTypes";
export {
    default as ColumnListRowHandler,
    type Column,
    type ColumnListRowHandlerProps
} from "./components/list/ResourceList/rowHandlers/Column";
export {
    default as GridListRowHandler,
    type GridListRowHandlerProps
} from "./components/list/ResourceList/rowHandlers/Grid";

export {
    default as Chat,
    type ChatHandle
} from "./components/chat/Chat/Chat";
export {
    DEFAULT_CHAT_STRINGS,
    DEFAULT_AVAILABLE_REACTIONS,
    type ChatAttachment,
    type ChatAttachmentKind,
    type ChatLoadOlderResponse,
    type ChatMessage,
    type ChatProps,
    type ChatReaction,
    type ChatSendInput,
    type ChatStrings,
    type ChatTranscriptStatus,
    type ChatUser
} from "./components/chat/Chat/types";

export {
    default as Compass,
    type CompassProps,
    type CompassMarker
} from "./components/navigation/compass/Compass";
export {
    default as PageIndex,
    scrollToSection,
    type PageIndexItem,
    type PageIndexProps
} from "./components/navigation/pageIndex/PageIndex";
export {
    default as ExpandableSection,
    type ExpandableSectionProps
} from "./components/navigation/expandableSection/ExpandableSection";
export {
    default as SectionHeading,
    type SectionHeadingProps
} from "./components/navigation/sectionHeading/SectionHeading";

export * from "./components/ui/badge";
export * from "./components/ui/button";
export * from "./components/ui/calendar";
export * from "./components/ui/card";
export * from "./components/ui/chart";
export * from "./components/ui/checkbox";
export * from "./components/ui/collapsible";
export * from "./components/ui/command";
export * from "./components/ui/context-menu";
export * from "./components/ui/dialog";
export * from "./components/ui/dropdown-menu";
export * from "./components/ui/hover-card";
export * from "./components/ui/input";
export * from "./components/ui/input-group";
export * from "./components/ui/label";
export * from "./components/ui/popover";
export * from "./components/ui/progress";
export * from "./components/ui/radio-group";
export * from "./components/ui/resizable";
export * from "./components/ui/scroll-area";
export * from "./components/ui/select";
export * from "./components/ui/separator";
export * from "./components/ui/sheet";
export * from "./components/ui/sidebar";
export * from "./components/ui/skeleton";
export * from "./components/ui/slider";
export * from "./components/ui/sonner";
export * from "./components/ui/steps";
export * from "./components/ui/switch";
export * from "./components/ui/tabs";
export * from "./components/ui/textarea";
export * from "./components/ui/tooltip";

export * from "./lib/codeThemes";
export * from "./lib/constants";
export * from "./lib/dateTimeUtils";
export * from "./lib/languages";
export * from "./lib/logging";
export * from "./lib/mowsContext/ActionManager";
export * from "./lib/mowsContext/appSettings";
export * from "./lib/mowsContext/coreActions";
export * from "./lib/mowsContext/HotkeyManager";
export * from "./lib/mowsContext/MowsContext";
export * from "./lib/mowsContext/SettingsManager";
export * from "./lib/mowsContext/useAppSetting";
export * from "./lib/mowsContext/useContextActions";
export * from "./lib/mapStyles";
export * from "./lib/themes";
export * from "./lib/timezoneUtils";
export * from "./lib/utils";
export * from "./lib/webStorage";

import "./main.css";
