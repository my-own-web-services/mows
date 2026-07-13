/**
 * Component-owned translation strings for {@link ImageEditor}, following the
 * `ColorCurves` `DEFAULT_*_STRINGS` pattern: the component ships English defaults
 * and a consumer may override any subset via the `strings` prop (e.g. wiring its
 * own `useMows().t` bundle). The component never touches a global i18n provider,
 * so it stays portable.
 */
export interface ImageEditorStrings {
    readonly editMenuLabel: string;
    readonly imagePreviewLabel: string;
    readonly resetEdits: string;
    readonly resetZoom: string;
    readonly zoomIn: string;
    readonly zoomOut: string;
    readonly exportImage: string;
    readonly exportFailed: string;

    // Tabs
    readonly toolAdjustments: string;
    readonly toolStraighten: string;
    readonly toolCensor: string;
    readonly toolSpot: string;

    // Adjustments
    readonly exposureLabel: string;
    readonly contrastLabel: string;
    readonly saturationLabel: string;

    // Curves (forwarded into <ColorCurves strings>)
    readonly curvesChannelRgb: string;
    readonly curvesChannelRed: string;
    readonly curvesChannelGreen: string;
    readonly curvesChannelBlue: string;
    readonly curvesResetChannel: string;
    readonly curvesResetAll: string;
    readonly curvesAddPoint: string;
    readonly curvesEditorAriaLabel: string;
    readonly curvesPointAriaLabel: string;

    // Straighten + crop
    readonly rotationLabel: string;
    readonly autoStraighten: string;
    readonly resetRotation: string;
    readonly cropLabel: string;
    readonly aspectLabel: string;
    readonly aspectFree: string;
    readonly aspectOriginal: string;
    readonly aspectSearch: string;
    readonly aspectEmpty: string;
    readonly aspectCustomLabel: string;
    readonly cropWidthAria: string;
    readonly cropHeightAria: string;
    readonly resetCrop: string;

    // Censor
    readonly censorBlack: string;
    readonly censorBlur: string;
    readonly toggleKind: string;
    readonly censorRemove: string;
    readonly censorRegionsLabel: string;
    readonly toolRect: string;
    readonly toolBrush: string;
    readonly brushSize: string;
    readonly brushFeather: string;
    readonly brushStrokesLabel: string;
    readonly blurStrength: string;

    // Spot removal / heal
    readonly spotHint: string;
    readonly spotHeal: string;
    readonly spotClone: string;
    readonly spotVisualize: string;
    readonly spotVisualizeAmount: string;
    readonly spotAutoDetect: string;
    readonly spotDetectFailed: string;
    readonly spotsLabel: string;
}

export const DEFAULT_IMAGE_EDITOR_STRINGS: ImageEditorStrings = {
    editMenuLabel: `Editing menu`,
    imagePreviewLabel: `Image preview`,
    resetEdits: `Reset edits`,
    resetZoom: `Reset zoom`,
    zoomIn: `Zoom in`,
    zoomOut: `Zoom out`,
    exportImage: `Export image`,
    exportFailed: `Export failed`,

    toolAdjustments: `Adjustments`,
    toolStraighten: `Straighten`,
    toolCensor: `Censor`,
    toolSpot: `Spot removal`,

    exposureLabel: `Exposure`,
    contrastLabel: `Contrast`,
    saturationLabel: `Saturation`,

    curvesChannelRgb: `RGB`,
    curvesChannelRed: `Red`,
    curvesChannelGreen: `Green`,
    curvesChannelBlue: `Blue`,
    curvesResetChannel: `Reset channel`,
    curvesResetAll: `Reset all`,
    curvesAddPoint: `Add point`,
    curvesEditorAriaLabel: `Tone curve`,
    curvesPointAriaLabel: `Curve point {index} of {total}`,

    rotationLabel: `Rotation`,
    autoStraighten: `Auto`,
    resetRotation: `Reset rotation`,
    cropLabel: `Crop`,
    aspectLabel: `Aspect ratio`,
    aspectFree: `Free`,
    aspectOriginal: `Original`,
    aspectSearch: `Search ratio …`,
    aspectEmpty: `No ratio found`,
    aspectCustomLabel: `Custom ratio`,
    cropWidthAria: `Ratio width`,
    cropHeightAria: `Ratio height`,
    resetCrop: `Reset crop`,

    censorBlack: `Black`,
    censorBlur: `Blur`,
    toggleKind: `Toggle black/blur`,
    censorRemove: `Remove region`,
    censorRegionsLabel: `Censored regions`,
    toolRect: `Rectangle`,
    toolBrush: `Brush`,
    brushSize: `Size`,
    brushFeather: `Feather`,
    brushStrokesLabel: `Brush strokes`,
    blurStrength: `Blur strength`,

    spotHint: `Click a spot; drag to a clean area to pick the source.`,
    spotHeal: `Heal`,
    spotClone: `Clone`,
    spotVisualize: `Visualize spots`,
    spotVisualizeAmount: `Contrast`,
    spotAutoDetect: `Auto-detect spots`,
    spotDetectFailed: `Could not detect spots`,
    spotsLabel: `Spot fixes`,
};
