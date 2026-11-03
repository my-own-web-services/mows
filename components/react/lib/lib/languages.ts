import type { CoreActionIds } from "./mowsContext/coreActions";
import type { AudioPlayerStrings } from "../components/files/audioPlayer/types";
import type { ChatStrings } from "../components/chat/Chat/types";
import type { ShareDialogStrings } from "../components/identity/shareDialog/types";
import type { ImageEditorStrings } from "../components/input/imageEditor/strings";

export interface BaseTranslation {
    /** All user-facing strings for the `<Chat>` surface (composer, rows, media). */
    chat: ChatStrings;
    /** All user-facing strings for the `<ImageEditor>` surface. The component still
     *  accepts a `strings` prop (highest precedence), but this library-level bundle is
     *  what gives German apps a German editor without hand-wiring every string (#163). */
    imageEditor: ImageEditorStrings;
    videoViewer: {
        play: string;
        pause: string;
        mute: string;
        unmute: string;
        volume: string;
        seek: string;
        playerControls: string;
        seekTo: string;
        quality: string;
        qualityAuto: string;
        captions: string;
        captionsOff: string;
        playbackRate: string;
        pictureInPicture: string;
        fullscreen: string;
        exitFullscreen: string;
        /** Accessible name of the autoplay-next switch (rendered only when a
         *  consumer wires `onAutoplayNextChange`). */
        autoplayNext: string;
        /** Ephemeral double-tap seek indicator for forward skips, e.g. "+20 s". */
        skipAheadSeconds: string;
        /** Ephemeral double-tap seek indicator for backward skips, e.g. "−10 s". */
        skipBackSeconds: string;
        /** Accessible name of the persistent progress bar (tap = reveal controls). */
        showControls: string;
        errorTitle: string;
        errorRetry: string;
        errorShaka: string;
        errorMedia: string;
        errorUnknown: string;
        loading: string;
    };
    /** User-facing strings for the flat `<ImageViewer>` surface. */
    imageViewer: {
        loadError: string;
    };
    /** User-facing strings for the `<Image360Viewer>` panorama surface. */
    image360Viewer: {
        /** Accessible name for the panorama when no `alt` is supplied. */
        label: string;
        loadError: string;
    };
    /** All user-facing strings for the `<AudioPlayer>` surface (transport
     *  controls, waveform seek label, error row). The component still accepts a
     *  `strings` prop (highest precedence); this library-level bundle gives
     *  German apps a German player without hand-wiring every string (#77). */
    audioPlayer: AudioPlayerStrings;
    /** All user-facing strings for the `<ShareDialog>` surface (title,
     *  subject tabs, action list, effect toggle, errors). The component
     *  still accepts a `strings` prop (highest precedence); this
     *  library-level bundle gives German apps a German share dialog
     *  without hand-wiring every string (finding 190). */
    shareDialog: ShareDialogStrings;
    primaryMenu: {
        loggedInAs: string;
        copyUserId: {
            label: string;
            title: string;
            copied: string;
        };
        profile: string;
        language: string;
        login: string;
        logout: string;
        theme: string;
        openMenu: string;
        switchUser: string;
        developerTools: string;
        developer: string;
    };
    /** Default fallback strings for `<SearchSelectPicker>` when the caller
     *  does not supply `placeholder`, `emptyText`, or `triggerTitle`. */
    searchSelectPicker: {
        placeholder: string;
        emptyText: string;
        triggerTitle: string;
    };
    languagePicker: {
        title: string;
        noLanguageFound: string;
        selectLanguage: string;
        /** Shown next to the language row that matches the browser's locale */
        systemLanguage: string;
    };
    themePicker: {
        title: string;
        selectTheme: string;
        noThemeFound: string;
        /** Shown next to "System" theme row — localised name for "dark" */
        systemThemeDark: string;
        /** Shown next to "System" theme row — localised name for "light" */
        systemThemeLight: string;
    };
    codeThemePicker: {
        title: string;
        label: string;
        selectCodeTheme: string;
        noCodeThemeFound: string;
    };
    mapStylePicker: {
        title: string;
        label: string;
        selectMapStyle: string;
        noMapStyleFound: string;
    };
    /** Accessible labels / tooltips for the `<Map>` control overlay. */
    map: {
        zoomIn: string;
        zoomOut: string;
        resetBearing: string;
        resetBearingAria: string;
        show3DBuildings: string;
        hide3DBuildings: string;
        showYourLocation: string;
        recenterOnLocation: string;
        recenterHint: string;
        waitingForFix: string;
        stopTracking: string;
        yourLocation: string;
        attribution: string;
        showAttribution: string;
        hideAttribution: string;
        loadError: string;
        containerMissing: string;
        noStyleAvailable: string;
    };
    /** Runtime strings for the `<LocationPicker>` form control (empty-state
     * hint, clear button, and the keyboard latitude / longitude fields). */
    locationPicker: {
        emptyHint: string;
        clear: string;
        latitude: string;
        longitude: string;
    };
    /** Runtime strings for the `<OptionPicker>` dropdown (default trigger
     * label and the zero-options empty state). */
    optionPicker: {
        trigger: string;
        empty: string;
    };
    settings: {
        title: string;
        description: string;
        formTab: string;
        jsonTab: string;
        save: string;
        reset: string;
        invalidJson: string;
        sections: {
            appearance: string;
            language: string;
            codeEditor: string;
            notifications: string;
            map: string;
            units: string;
        };
        labels: {
            theme: string;
            language: string;
            codeTheme: string;
            showWhitespace: string;
            wrap: string;
            showLineNumbers: string;
            bracketPairColorization: string;
            toastPosition: string;
            mapStyle: string;
            temperatureUnit: string;
        };
        toastPositions: {
            topLeft: string;
            topCenter: string;
            topRight: string;
            bottomLeft: string;
            bottomCenter: string;
            bottomRight: string;
        };
        temperatureUnits: {
            celsius: string;
            fahrenheit: string;
            kelvin: string;
        };
        /** Fallback group label for app-registered settings whose
         * schema entry didn't declare a `group`. Rendered as the
         * section heading in `<SettingsPanel>`. */
        appSectionDefaultGroup: string;
    };
    keyboardShortcuts: {
        label: string;
        title: string;
        resetAll: string;
        edit: string;
        reset: string;
        delete: string;
        searchPlaceholder: string;
        searchAriaLabel: string;
        actionNotFound: string;
        noActionsFound: string;
        addHotkeyButton: string;
        hotkeyDialog: {
            editTitle: string;
            addTitle: string;
            editDescription: string;
            addDescription: string;
            pressKeys: string;
            cancel: string;
            save: string;
            addHotkey: string;
            keyAlreadyInUse: string;
            recordingFieldAriaLabel: string;
        };
    };
    consoleManager: {
        split: string;
        kill: string;
        rename: string;
        splitTerminal: string;
        killTerminal: string;
        moveUp: string;
        moveDown: string;
        /** Toolbar `+` button. `{label}` is the default console type label. */
        newConsole: string;
        /** Toolbar type-picker chevron next to `+`. */
        openNewConsoleOfType: string;
        /** Empty tab-list placeholder. */
        noTerminals: string;
        /** Empty content-area placeholder. */
        noTerminalsOpen: string;
        /** Accessible label for the inline rename text field. */
        renameTerminal: string;
    };
    dateTimePicker: {
        ariaLabel: string;
        timezoneLabel: string;
        /** Column header + listbox aria-label for the TimePicker columns. */
        hours: string;
        minutes: string;
        seconds: string;
        /** Visible field labels above the range text inputs. */
        startLabel: string;
        endLabel: string;
        /** Visible field labels above the range TimePickers. */
        startTimeLabel: string;
        endTimeLabel: string;
        /** Accessible labels for the range text inputs. */
        startAriaLabel: string;
        endAriaLabel: string;
        /** Accessible labels for the DateTimeInput icon buttons. */
        openCalendar: string;
        confirmInput: string;
        /** TimezoneSelector strings. */
        selectTimezone: string;
        searchTimezone: string;
        noTimezoneFound: string;
        /** Range duration summary. `{days}` / `{nights}` are replaced with the
         * localized, count-inflected sub-strings below; `{count}` inside those
         * is the number. */
        duration: {
            format: string;
            dayOne: string;
            dayOther: string;
            nightOne: string;
            nightOther: string;
        };
        /** Inline validation messages shown below the text inputs. */
        errors: {
            /** Typed text could not be parsed into a date/time. */
            invalidInput: string;
            /** Range end was typed before the range start. */
            endBeforeStart: string;
        };
    };
    /** Strings for the date-only `<DatePicker>` (no time-of-day). */
    datePicker: {
        /** Accessible label for the text input. */
        ariaLabel: string;
        /** Accessible label for the inline clear button (`clearable` fields). */
        clearDate: string;
        /** Inline validation message shown below the text input. */
        errors: {
            /** Typed text could not be parsed into a date. */
            invalidInput: string;
        };
    };
    /** Accessible labels for the `<Timeline>` scrubber controls. Callers can
     * still override any subset via the `labels` prop. */
    timeline: {
        resetZoom: string;
        panLeft: string;
        panRight: string;
        zoomIn: string;
        zoomOut: string;
        scrubber: string;
        leftHandle: string;
        rightHandle: string;
    };
    calendar: {
        /** Accessible label for the year-picker overlay (role="dialog"). */
        yearPicker: string;
        /** Label for the caption button that opens the year picker. */
        selectYear: string;
        /** Label for the "previous decade" navigation button. */
        previousYears: string;
        /** Label for the "next decade" navigation button. */
        nextYears: string;
        /** Label for the button that closes the year picker. */
        closeYearPicker: string;
    };
    command: {
        /**
         * Default accessible name for the `CommandInput` combobox when the
         * caller supplies neither `aria-label` nor `aria-labelledby`. Without
         * it the combobox is named only by its (optional) placeholder, which
         * disappears from the accessibility tree once the user types.
         */
        searchLabel: string;
        /** Visually-hidden `DialogTitle` for the `CommandDialog` — every Radix
         * dialog needs an accessible name even when the visual UI has none. */
        menuTitle: string;
    };
    /** Accessible / screen-reader-facing strings baked into the shadcn `ui/`
     * primitives (dialog, sheet, sidebar, data-table). Read optionally from the
     * Mows context so the primitives still work provider-free in unit tests,
     * with an English fallback baked in at the call site. */
    ui: {
        /** `sr-only` label on the dialog + sheet close (X) button. */
        close: string;
        /** Accessible name / tooltip of the sidebar toggle + rail. */
        toggleSidebar: string;
        /** Visually-hidden title of the mobile sidebar sheet. */
        sidebarTitle: string;
        /** Visually-hidden description of the mobile sidebar sheet. */
        sidebarDescription: string;
        /** Tooltip on the sidebar resize rail. */
        dragToResize: string;
        /** Default `<DataTable>` empty-state text when no `emptyText` is passed. */
        noRows: string;
    };
    scheduler: {
        ariaLabel: string;
        today: string;
        previous: string;
        next: string;
        addEvent: string;
        allDay: string;
        noEvents: string;
        /** Month-cell overflow; `{count}` is replaced at render time. */
        moreEvents: string;
        /** Calendar-week abbreviation shown in agenda day headers (e.g. "KW"). */
        weekAbbrev: string;
        views: { month: string; week: string; day: string; agenda: string };
    };
    floorplanEditor: {
        /** Accessible name of the editing stage (`role="application"`). */
        ariaLabel: string;
        tools: {
            select: string;
            pan: string;
            wall: string;
            zone: string;
            stairs: string;
            door: string;
            window: string;
            fixture: string;
            calibrate: string;
        };
        /** Type names used for unlabeled panel rows ("Wall 3") and the inspector. */
        kinds: {
            wall: string;
            door: string;
            window: string;
            zone: string;
            stairs: string;
            fixture: string;
            custom: string;
        };
        elementsPanel: {
            heading: string;
            empty: string;
            /** Per-row delete button; `{label}` is the row's display name. */
            deleteElement: string;
            background: string;
        };
        inspector: {
            empty: string;
            /** `{count}` is replaced at render time. */
            multiple: string;
            label: string;
            thickness: string;
            height: string;
            baseHeight: string;
            width: string;
            sillHeight: string;
            hinge: string;
            hingeStart: string;
            hingeEnd: string;
            swingSide: string;
            swingLeft: string;
            swingRight: string;
            directionDeg: string;
            steps: string;
            targetLevel: string;
            none: string;
            opacity: string;
            deleteSelection: string;
        };
        levels: {
            heading: string;
            add: string;
            remove: string;
            /** `{n}` is replaced with the next ordinal. */
            defaultName: string;
        };
        topBar: {
            zoomIn: string;
            zoomOut: string;
            fit: string;
            undo: string;
            redo: string;
            togglePanel: string;
        };
        calibration: {
            hint: string;
            title: string;
            body: string;
            distance: string;
            apply: string;
            tooClose: string;
        };
        background: {
            calibrate: string;
            remove: string;
        };
        draft: {
            finish: string;
            cancel: string;
        };
        /** Warning tooltip on an opening whose wall segment is too short. */
        invalidOpening: string;
        /** Undo-bridge error when a history entry references removed elements. */
        undoTargetMissing: string;
    };
    /**
     * Dynamic action-label lookup keyed by actionId. Every built-in
     * `CoreActionIds` value is REQUIRED (so a core action translated in one
     * locale but forgotten in another is a compile error, not a silent runtime
     * fallback), while the `[key: string]` index signature keeps the map open
     * for app-registered action ids added via declaration merging.
     */
    actions: Record<CoreActionIds, string> & {
        [key: string]: string;
    };
    /** Runtime toasts emitted by ActionManager for undo / redo failures.
     * Tokens: `{error}` (original error message), `{n}` (retry count). */
    actionHistory: {
        undoFailed: string;
        undoNoHandler: string;
        undoDropped: string;
        auditPersistenceDisabled: string;
    };
    /** `disabledReasonText` surfaced (as a tooltip / aria description) when a
     * built-in global action — login, logout, undo, redo — is currently
     * unavailable. */
    actionTooltips: {
        alreadyLoggedIn: string;
        notLoggedIn: string;
        nothingToUndo: string;
        nothingToRedo: string;
    };
    historyPanel: {
        title: string;
        emptyState: string;
        searchPlaceholder: string;
        categoryFilter: string;
        undoToHere: string;
        clearButton: string;
        clearConfirmation: string;
        unknownAction: string;
        otherTab: string;
    };
    commandPalette: {
        placeholder: string;
        noResults: string;
        suggestions: string;
        recentCommands: string;
    };
    /** Fallback labels for the imperative modal slot (confirm / alert /
     * prompt) rendered by `<ModalHandler>` when a caller does not supply
     * its own button labels. */
    modalHandler: {
        imperative: {
            confirmDefault: string;
            cancelDefault: string;
            dismissDefault: string;
            validationFallback: string;
            severityInfo: string;
            severityWarning: string;
            severityError: string;
            severitySuccess: string;
        };
    };
    devPanel: {
        tasks: {
            title: string;
            description: string;
            searchPlaceholder: string;
            runAllTitle: string;
            runAllButton: string;
            running: string;
            individualTitle: string;
            /** `{query}` is interpolated with the current search text. */
            noTasksFound: string;
            /** `{count}` is interpolated with the number of matching tasks. */
            tasksCount: string;
            /** Empty state shown when no tasks are registered at all. */
            emptyTitle: string;
            /** `{prop}` is interpolated with the `devTools` prop name. */
            emptyDescription: string;
            /** Accessible label / tooltip for a task's Run button. */
            runLabel: string;
        };
        apiTests: {
            title: string;
            description: string;
            searchPlaceholder: string;
            runAllTitle: string;
            runAllButton: string;
            running: string;
            individualTitle: string;
            /** `{query}` is interpolated with the current search text. */
            noTestsFound: string;
            /** `{count}` is interpolated with the number of matching tests. */
            testsCount: string;
            /** Empty state shown when no API tests are registered at all. */
            emptyTitle: string;
            /** `{prop}` is interpolated with the `devTools` prop name. */
            emptyDescription: string;
            /** Accessible label / tooltip for a test's Run button. */
            runLabel: string;
            /** Accessible label for the run-mode picker group. */
            runModeLabel: string;
            runMode: {
                sequential: string;
                parallel: string;
            };
        };
        status: {
            idle: string;
            running: string;
            success: string;
            error: string;
        };
    };
    loggingConfig: {
        title: string;
        description: string;
        defaultLevel: string;
        fileFilters: string;
        noFileFilters: string;
        addFileFilter: string;
        filePatternPlaceholder: string;
        logLevel: string;
        remove: string;
        add: string;
    };
    devTools: {
        title: string;
        description: string;
    };
    resourceList: {
        reload: string;
        crossListDoesNotAcceptDrops: string;
        emptyTitle: string;
        emptyDescription: string;
        listLabel: string;
        sortColumnLabel: string;
        sortedAscending: string;
        sortedDescending: string;
        columnsHeader: string;
        columnLayoutName: string;
        gridLayoutName: string;
        selectAll: string;
        selectRow: string;
        gridColumnCount: string;
    };
    /** Strings for the default fallback UI rendered by `<ErrorBoundary>`. */
    errorBoundary: {
        /** Heading of the default fallback card. */
        title: string;
        /** Label on the reset button in the default fallback card. */
        tryAgain: string;
        /** Toast message shown when the caught error has no message of its own. */
        somethingWentWrong: string;
    };
    buttonSelect: {
        /** Accessible name for the `<ButtonSelect>` group wrapper when the
         *  consumer does not pass an explicit `ariaLabel`. */
        groupLabel: string;
    };
    pageIndex: {
        heading: string;
        ariaLabel: string;
    };
    expandableCode: {
        expand: string;
        collapse: string;
    };
    codeSnippet: {
        blockAriaLabel: string;
    };
    keyComboRecorder: {
        heading: string;
        hint: string;
        start: string;
        stop: string;
        clear: string;
        listening: string;
        captured: string;
    };
    keys: {
        ctrl: string;
        alt: string;
        altgr: string;
        fn: string;
        shift: string;
        meta: string;
        command: string;
        enter: string;
        esc: string;
        tab: string;
        space: string;
        backspace: string;
        capsLock: string;
        del: string;
        insert: string;
        home: string;
        end: string;
        pageUp: string;
        pageDown: string;
        pause: string;
        scrollLock: string;
        numLock: string;
        printScreen: string;
        arrowUp: string;
        arrowDown: string;
        arrowLeft: string;
        arrowRight: string;
        menu: string;
    };
}

export interface Translation extends BaseTranslation {}

/**
 * Resolve the best matching {@link Language} for a stored/preferred code,
 * falling back to the browser locale and finally the first configured
 * language. Matching is case-insensitive and subtag-aware in both
 * directions, so a browser locale of `de-AT` matches a language
 * registered as `de` *and* a stored `de` matches a language registered as
 * `de-DE`. Never throws as long as `languages` is non-empty — this is the
 * single language-selection implementation shared by the provider.
 */
export const resolveLanguage = (
    languages: Language[],
    preferredCode: string | undefined
): Language => {
    if (languages.length === 0) {
        throw new Error(
            `resolveLanguage requires a non-empty languages list; MowsProvider was mounted with an empty \`languages\` prop`
        );
    }

    const findByCode = (target: string | undefined): Language | undefined => {
        if (!target) return undefined;
        const lower = target.toLowerCase();
        const exact = languages.find((l) => l.code.toLowerCase() === lower);
        if (exact) return exact;
        // Subtag match both ways: compare the primary subtag of each side so
        // `de-DE` ↔ `de` ↔ `de-AT` all resolve to the same registered entry.
        const subtag = lower.split(`-`)[0];
        return languages.find((l) => l.code.toLowerCase().split(`-`)[0] === subtag);
    };

    const stored = findByCode(preferredCode);
    if (stored) return stored;

    const browserCode =
        typeof navigator !== `undefined`
            ? navigator.language || navigator.languages?.[0] || `en-US`
            : `en-US`;

    return findByCode(browserCode) ?? findByCode(`en-US`) ?? languages[0];
};

export interface Language {
    code: string;
    originalName: string;
    englishName: string;
    emoji: string;
    /** Writing direction of the locale. Applied to
     * `document.documentElement.dir` when the language is activated so
     * RTL locales register correctly (components ship `rtl:` styles).
     * Defaults to `"ltr"` when omitted. */
    dir?: `ltr` | `rtl`;
    import: () => Promise<{ default: Translation }>;
}

