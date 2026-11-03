import type { BaseTranslation } from "../../languages";
import { DEFAULT_CHAT_STRINGS } from "../../../components/chat/Chat/types";
import { DEFAULT_SHARE_DIALOG_STRINGS } from "../../../components/identity/shareDialog/types";
import { DEFAULT_IMAGE_EDITOR_STRINGS } from "../../../components/input/imageEditor/strings";
import { CoreActionIds } from "../../mowsContext/coreActions";

const translation: BaseTranslation = {
    // The bundled English defaults are the canonical Chat copy — reuse them
    // verbatim so the en-US locale never drifts from DEFAULT_CHAT_STRINGS.
    chat: DEFAULT_CHAT_STRINGS,
    // Likewise reuse the ImageEditor English defaults verbatim (#163).
    imageEditor: DEFAULT_IMAGE_EDITOR_STRINGS,
    videoViewer: {
        play: `Play`,
        pause: `Pause`,
        mute: `Mute`,
        unmute: `Unmute`,
        volume: `Volume`,
        seek: `Seek`,
        playerControls: `Player controls`,
        seekTo: `Seek to`,
        quality: `Quality`,
        qualityAuto: `Auto`,
        captions: `Subtitles`,
        captionsOff: `Off`,
        playbackRate: `Playback speed`,
        pictureInPicture: `Picture in picture`,
        fullscreen: `Enter fullscreen`,
        exitFullscreen: `Exit fullscreen`,
        autoplayNext: `Autoplay next`,
        skipAheadSeconds: `+{seconds} s`,
        skipBackSeconds: `−{seconds} s`,
        showControls: `Show controls`,
        errorTitle: `Playback failed`,
        errorRetry: `Retry`,
        errorShaka: `Shaka error (code {code}, category {category})`,
        errorMedia: `Media playback failed (code {code})`,
        errorUnknown: `Unknown playback error`,
        loading: `Loading…`
    },
    imageViewer: {
        loadError: `Image failed to load`
    },
    image360Viewer: {
        label: `360° panorama`,
        loadError: `Panorama failed to load`
    },
    audioPlayer: {
        play: `Play`,
        pause: `Pause`,
        mute: `Mute`,
        unmute: `Unmute`,
        volume: `Volume`,
        seek: `Seek`,
        seekTo: `Seek to`,
        skipBackward: `Skip backward`,
        skipForward: `Skip forward`,
        playbackRate: `Playback speed`,
        download: `Download`,
        errorTitle: `Playback failed`,
        errorRetry: `Retry`,
        loading: `Loading…`,
        waveform: `Waveform`
    },
    // The bundled English defaults are the canonical ShareDialog copy —
    // reuse them verbatim so the en-US locale never drifts (finding 190).
    shareDialog: DEFAULT_SHARE_DIALOG_STRINGS,
    primaryMenu: {
        loggedInAs: `Signed in as`,
        copyUserId: {
            label: `Copy User ID`,
            title: `Copy User ID to clipboard`,
            copied: `Copied`
        },
        profile: `Profile`,
        language: `Language`,
        login: `Login`,
        logout: `Logout`,
        theme: `Theme`,
        openMenu: `Open menu`,
        switchUser: `Switch User`,
        developerTools: `Developer Tools`,
        developer: `Developer`
    },
    searchSelectPicker: {
        placeholder: `Search…`,
        emptyText: `No results found`,
        triggerTitle: `Select`
    },
    languagePicker: {
        title: `Language Selector`,
        noLanguageFound: `No language found`,
        selectLanguage: `Select language`,
        systemLanguage: `(system)`
    },
    themePicker: {
        title: `Theme Selector`,
        selectTheme: `Select theme`,
        noThemeFound: `No theme found`,
        systemThemeDark: `dark`,
        systemThemeLight: `light`
    },
    codeThemePicker: {
        title: `Code Theme Selector`,
        label: `Code theme`,
        selectCodeTheme: `Select code theme`,
        noCodeThemeFound: `No code theme found`
    },
    mapStylePicker: {
        title: `Map Style Selector`,
        label: `Map style`,
        selectMapStyle: `Select map style`,
        noMapStyleFound: `No map style found`
    },
    map: {
        zoomIn: `Zoom in`,
        zoomOut: `Zoom out`,
        resetBearing: `Reset bearing to north`,
        resetBearingAria: `Compass — reset bearing to north`,
        show3DBuildings: `Show 3D buildings`,
        hide3DBuildings: `Hide 3D buildings`,
        showYourLocation: `Show your location`,
        recenterOnLocation: `Recenter on your location`,
        recenterHint: `Recenter on your location`,
        waitingForFix: `Waiting for location fix…`,
        stopTracking: `Stop showing your location`,
        yourLocation: `Your location`,
        attribution: `Map attribution`,
        showAttribution: `Show map attribution`,
        hideAttribution: `Hide map attribution`,
        loadError: `Map failed to load`,
        containerMissing: `Map container missing`,
        noStyleAvailable: `No map style available`
    },
    locationPicker: {
        emptyHint: `Click the map to pick a location`,
        clear: `Clear picked location`,
        latitude: `Latitude`,
        longitude: `Longitude`
    },
    optionPicker: {
        trigger: `Options`,
        empty: `No options available`
    },
    settings: {
        title: `Settings`,
        description: `Configure all preferences in one place`,
        formTab: `Form`,
        jsonTab: `JSON`,
        save: `Save`,
        reset: `Reset`,
        invalidJson: `Invalid JSON`,
        sections: {
            appearance: `Appearance`,
            language: `Language`,
            codeEditor: `Code editor`,
            notifications: `Notifications`,
            map: `Map`,
            units: `Units`
        },
        labels: {
            theme: `Theme`,
            language: `Language`,
            codeTheme: `Code theme`,
            showWhitespace: `Show whitespace`,
            wrap: `Wrap long lines`,
            showLineNumbers: `Show line numbers`,
            bracketPairColorization: `Colorize bracket pairs`,
            toastPosition: `Toast position`,
            mapStyle: `Map style`,
            temperatureUnit: `Temperature unit`
        },
        toastPositions: {
            topLeft: `Top left`,
            topCenter: `Top center`,
            topRight: `Top right`,
            bottomLeft: `Bottom left`,
            bottomCenter: `Bottom center`,
            bottomRight: `Bottom right`
        },
        temperatureUnits: {
            celsius: `Celsius (°C)`,
            fahrenheit: `Fahrenheit (°F)`,
            kelvin: `Kelvin (K)`
        },
        /** Fallback label used in `<SettingsPanel>` for app-registered
         * settings whose schema entry omitted the `group` field. */
        appSectionDefaultGroup: `Other`
    },
    keyboardShortcuts: {
        label: `Keyboard Shortcuts`,
        title: `Keyboard Shortcuts`,
        resetAll: `Reset All`,
        edit: `Edit`,
        reset: `Reset`,
        delete: `Delete`,
        searchPlaceholder: `Search actions...`,
        searchAriaLabel: `Search actions`,
        actionNotFound: `Action not found`,
        noActionsFound: `No actions found matching "{searchQuery}"`,
        addHotkeyButton: `Add Hotkey`,
        hotkeyDialog: {
            editTitle: `Edit Keyboard Shortcut`,
            addTitle: `Add New Hotkey`,
            editDescription: `Press the key combination you want to use for this action.`,
            addDescription: `Add a new hotkey for`,
            pressKeys: `Press keys...`,
            cancel: `Cancel`,
            save: `Save`,
            addHotkey: `Add Hotkey`,
            keyAlreadyInUse: `This combination is already used by "{action}"`,
            recordingFieldAriaLabel: `Record key combination`
        }
    },
    consoleManager: {
        split: `Split`,
        kill: `Kill`,
        rename: `Rename`,
        splitTerminal: `Split Terminal`,
        killTerminal: `Kill Terminal`,
        moveUp: `Move Up`,
        moveDown: `Move Down`,
        newConsole: `New {label}`,
        openNewConsoleOfType: `Open new console of a specific type`,
        noTerminals: `No terminals`,
        noTerminalsOpen: `No terminals open — press + to start one.`,
        renameTerminal: `Terminal name`
    },
    dateTimePicker: {
        ariaLabel: `Date and time`,
        timezoneLabel: `Timezone`,
        hours: `Hours`,
        minutes: `Minutes`,
        seconds: `Seconds`,
        startLabel: `Start`,
        endLabel: `End`,
        startTimeLabel: `Start time`,
        endTimeLabel: `End time`,
        startAriaLabel: `Start date and time`,
        endAriaLabel: `End date and time`,
        openCalendar: `Open calendar`,
        confirmInput: `Confirm date input`,
        selectTimezone: `Select timezone...`,
        searchTimezone: `Search timezone...`,
        noTimezoneFound: `No timezone found.`,
        duration: {
            format: `{days}, {nights}`,
            dayOne: `{count} day`,
            dayOther: `{count} days`,
            nightOne: `{count} night`,
            nightOther: `{count} nights`
        },
        errors: {
            invalidInput: `Enter a valid date and time`,
            endBeforeStart: `End must be on or after the start`
        }
    },
    datePicker: {
        ariaLabel: `Date`,
        clearDate: `Clear date`,
        errors: {
            invalidInput: `Enter a valid date`
        }
    },
    timeline: {
        resetZoom: `Reset zoom`,
        panLeft: `Pan left`,
        panRight: `Pan right`,
        zoomIn: `Zoom in`,
        zoomOut: `Zoom out`,
        scrubber: `Timeline scrubber — drag to pan, drag the edges to zoom`,
        leftHandle: `Resize from left (zoom)`,
        rightHandle: `Resize from right (zoom)`
    },
    calendar: {
        yearPicker: `Year picker`,
        selectYear: `Select year`,
        previousYears: `Previous years`,
        nextYears: `Next years`,
        closeYearPicker: `Close year picker`
    },
    command: {
        searchLabel: `Search`,
        menuTitle: `Command Menu`
    },
    ui: {
        close: `Close`,
        toggleSidebar: `Toggle Sidebar`,
        sidebarTitle: `Sidebar`,
        sidebarDescription: `Displays the mobile sidebar.`,
        dragToResize: `Drag or use arrow keys to resize · double-click to reset`,
        noRows: `No rows`
    },
    scheduler: {
        ariaLabel: `Event calendar`,
        today: `Today`,
        previous: `Previous`,
        next: `Next`,
        addEvent: `Add event`,
        allDay: `All day`,
        noEvents: `No events`,
        moreEvents: `+{count} more`,
        weekAbbrev: `Wk`,
        views: { month: `Month`, week: `Week`, day: `Day`, agenda: `Agenda` }
    },
    floorplanEditor: {
        ariaLabel: `Floor plan editor`,
        tools: {
            select: `Select`,
            pan: `Pan`,
            wall: `Wall`,
            zone: `Zone`,
            stairs: `Stairs`,
            door: `Door`,
            window: `Window`,
            fixture: `Fixture`,
            calibrate: `Calibrate scale`
        },
        kinds: {
            wall: `Wall`,
            door: `Door`,
            window: `Window`,
            zone: `Zone`,
            stairs: `Stairs`,
            fixture: `Fixture`,
            custom: `Element`
        },
        elementsPanel: {
            heading: `Elements`,
            empty: `No elements on this level yet.`,
            deleteElement: `Delete {label}`,
            background: `Background image`
        },
        inspector: {
            empty: `Select an element to edit it.`,
            multiple: `{count} elements selected`,
            label: `Label`,
            thickness: `Thickness (m)`,
            height: `Height (m)`,
            baseHeight: `Base height (m)`,
            width: `Width (m)`,
            sillHeight: `Sill height (m)`,
            hinge: `Hinge`,
            hingeStart: `Start`,
            hingeEnd: `End`,
            swingSide: `Opens to`,
            swingLeft: `Left`,
            swingRight: `Right`,
            directionDeg: `Direction (°)`,
            steps: `Steps`,
            targetLevel: `Leads to level`,
            none: `none`,
            opacity: `Opacity`,
            deleteSelection: `Delete selection`
        },
        levels: {
            heading: `Level`,
            add: `Add level`,
            remove: `Delete level`,
            defaultName: `Level {n}`
        },
        topBar: {
            zoomIn: `Zoom in`,
            zoomOut: `Zoom out`,
            fit: `Fit to content`,
            undo: `Undo`,
            redo: `Redo`,
            togglePanel: `Toggle side panel`
        },
        calibration: {
            hint: `Click two points with a known distance (Esc cancels).`,
            title: `Set scale`,
            body: `How far apart are the two marked points in reality?`,
            distance: `Distance (m)`,
            apply: `Apply`,
            tooClose: `The two points are too close together.`
        },
        background: {
            calibrate: `Calibrate scale`,
            remove: `Remove background`
        },
        draft: {
            finish: `Finish`,
            cancel: `Cancel`
        },
        invalidOpening: `This opening does not fit its wall segment.`,
        undoTargetMissing: `The document changed — this undo step no longer applies.`
    },
    actions: {
        "floorplanEditor.cmd.addElements": `Add {count} element(s)`,
        "floorplanEditor.cmd.removeElements": `Delete {count} element(s)`,
        "floorplanEditor.cmd.moveElements": `Move {count} element(s)`,
        "floorplanEditor.cmd.moveVertex": `Move corner point`,
        "floorplanEditor.cmd.moveOpening": `Move opening`,
        "floorplanEditor.cmd.updateProperties": `Edit properties`,
        "floorplanEditor.cmd.addLevel": `Add level`,
        "floorplanEditor.cmd.removeLevel": `Delete level`,
        "floorplanEditor.cmd.setBackground": `Change background`,
        [CoreActionIds.OPEN_COMMAND_PALETTE]: `Open command palette`,
        [CoreActionIds.OPEN_KEYBOARD_SHORTCUTS]: `Open keyboard shortcuts`,
        [CoreActionIds.OPEN_LANGUAGE_SETTINGS]: `Open language settings`,
        [CoreActionIds.OPEN_THEME_SELECTOR]: `Open theme selector`,
        [CoreActionIds.OPEN_PRIMARY_MENU]: `Open primary menu`,
        [CoreActionIds.LOGIN]: `Login`,
        [CoreActionIds.LOGOUT]: `Logout`,
        [CoreActionIds.OPEN_DEV_TOOLS]: `Open developer tools`,
        [CoreActionIds.OPEN_CODE_THEME_SELECTOR]: `Open code theme selector`,
        [CoreActionIds.OPEN_SETTINGS]: `Open settings`,
        [CoreActionIds.UNDO]: `Undo`,
        [CoreActionIds.REDO]: `Redo`,
        [CoreActionIds.OPEN_HISTORY]: `Open action history`,
        [CoreActionIds.SET_THEME]: `Set theme to {themeId}`,
        [CoreActionIds.REPLACE_SETTINGS_BLOB]: `Replace settings`
    },
    actionHistory: {
        undoFailed: `Could not undo: {error}`,
        undoNoHandler: `Cannot undo: action not available`,
        undoDropped: `Could not undo after {n} attempts; entry removed`,
        auditPersistenceDisabled: `Action history will not persist for this session due to storage quota`
    },
    actionTooltips: {
        alreadyLoggedIn: `Already logged in`,
        notLoggedIn: `Not logged in`,
        nothingToUndo: `Nothing to undo`,
        nothingToRedo: `Nothing to redo`
    },
    historyPanel: {
        title: `Action history`,
        emptyState: `No actions yet`,
        searchPlaceholder: `Search…`,
        categoryFilter: `Filter by category`,
        undoToHere: `Undo to here`,
        clearButton: `Clear history`,
        clearConfirmation: `Clear all history? This cannot be undone.`,
        unknownAction: `Unknown action`,
        otherTab: `From another tab`
    },
    commandPalette: {
        placeholder: `Type a command or search...`,
        noResults: `No results found.`,
        suggestions: `Suggestions`,
        recentCommands: `Recent Commands`
    },
    modalHandler: {
        imperative: {
            confirmDefault: `Confirm`,
            cancelDefault: `Cancel`,
            dismissDefault: `OK`,
            validationFallback: `Invalid value`,
            severityInfo: `Info:`,
            severityWarning: `Warning:`,
            severityError: `Error:`,
            severitySuccess: `Success:`
        }
    },
    devPanel: {
        tasks: {
            title: `Tasks`,
            description: `Search, run, and monitor development tasks`,
            searchPlaceholder: `Search tasks...`,
            runAllTitle: `Run All Tasks`,
            runAllButton: `Run All Tasks`,
            running: `Running...`,
            individualTitle: `Individual Tasks`,
            noTasksFound: `No tasks found matching “{query}”`,
            tasksCount: `{count} tasks`,
            emptyTitle: `No tasks registered`,
            emptyDescription: `Register development tasks via the {prop} prop on <MowsProvider>.`,
            runLabel: `Run task`
        },
        apiTests: {
            title: `API Tests`,
            description: `Search, run, and monitor API integration tests`,
            searchPlaceholder: `Search tests...`,
            runAllTitle: `Run All Tests`,
            runAllButton: `Run All Tests`,
            running: `Running...`,
            individualTitle: `Individual Tests`,
            noTestsFound: `No tests found matching “{query}”`,
            testsCount: `{count} tests`,
            emptyTitle: `No API tests registered`,
            emptyDescription: `Register API tests via the {prop} prop on <MowsProvider>.`,
            runLabel: `Run test`,
            runModeLabel: `Run mode`,
            runMode: {
                sequential: `Sequential (one at a time)`,
                parallel: `Parallel (all at once)`
            }
        },
        status: {
            idle: `Idle`,
            running: `Running`,
            success: `Success`,
            error: `Error`
        }
    },
    loggingConfig: {
        title: `Logging Configuration`,
        description: `Configure logging levels and file-specific filters`,
        defaultLevel: `Default Log Level`,
        fileFilters: `File-Specific Filters`,
        noFileFilters: `No file-specific filters configured`,
        addFileFilter: `Add File Filter`,
        filePatternPlaceholder: `e.g., HotkeyManager, FileViewer`,
        logLevel: `Log level`,
        remove: `Remove`,
        add: `Add`
    },
    devTools: {
        title: `Developer Tools`,
        description: `Development tasks, API tests, and logging configuration`
    },
    resourceList: {
        reload: `Reload`,
        crossListDoesNotAcceptDrops: `This list does not accept these items`,
        emptyTitle: `Nothing here yet`,
        emptyDescription: `There are no items to display.`,
        listLabel: `Resource list`,
        sortColumnLabel: `sortable`,
        sortedAscending: `sorted ascending`,
        sortedDescending: `sorted descending`,
        columnsHeader: `Columns`,
        columnLayoutName: `Columns`,
        gridLayoutName: `Grid`,
        selectAll: `Select all`,
        selectRow: `Select row`,
        gridColumnCount: `Columns per row`
    },
    errorBoundary: {
        title: `Something went wrong`,
        tryAgain: `Try again`,
        somethingWentWrong: `Something went wrong`
    },
    buttonSelect: {
        groupLabel: `Button group`
    },
    pageIndex: {
        heading: `On this page`,
        ariaLabel: `On this page`
    },
    expandableCode: {
        expand: `Expand`,
        collapse: `Collapse`
    },
    codeSnippet: {
        blockAriaLabel: `Code snippet`
    },
    keyComboRecorder: {
        heading: `Record key combos`,
        hint: `Click "Start recording" then press any combos on your keyboard — each press is appended to the list below. A modifier key released alone (e.g. just Shift) is also captured. Press Escape (or click "Stop recording") when you're done.`,
        start: `Start recording`,
        stop: `Stop recording`,
        clear: `Clear`,
        listening: `Listening — press any key combo, Escape to stop…`,
        captured: `Captured`
    },
    keys: {
        ctrl: `Ctrl`,
        alt: `Alt`,
        altgr: `AltGr`,
        fn: `Fn`,
        shift: `Shift`,
        meta: `Win`,
        command: `Command`,
        enter: `Enter`,
        esc: `Esc`,
        tab: `Tab`,
        space: `Space`,
        backspace: `Backspace`,
        capsLock: `Caps Lock`,
        del: `Del`,
        insert: `Ins`,
        home: `Home`,
        end: `End`,
        pageUp: `Pg`,
        pageDown: `Pg`,
        pause: `Pause`,
        scrollLock: `ScrLk`,
        numLock: `NumLk`,
        printScreen: `PrtSc`,
        arrowUp: `Arrow Up`,
        arrowDown: `Arrow Down`,
        arrowLeft: `Arrow Left`,
        arrowRight: `Arrow Right`,
        menu: `Menu`
    }
};

export default translation;
