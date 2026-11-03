import type { BaseTranslation } from "../../languages";
import { CoreActionIds } from "../../mowsContext/coreActions";

const translation: BaseTranslation = {
    chat: {
        sendButton: `Senden`,
        inputPlaceholder: `Nachricht schreiben…`,
        cancel: `Abbrechen`,
        save: `Speichern`,
        edit: `Bearbeiten`,
        delete: `Löschen`,
        reply: `Antworten`,
        react: `Reagieren`,
        retry: `Erneut versuchen`,
        editedLabel: `bearbeitet`,
        replyingTo: `Antwort an`,
        typingOne: `{name} schreibt…`,
        typingTwo: `{a} und {b} schreiben…`,
        typingMany: `{count} Personen schreiben…`,
        loadingOlder: `Ältere Nachrichten werden geladen…`,
        noMore: `Beginn der Unterhaltung`,
        newMessages: `Neue Nachrichten — zur neuesten springen`,
        newMessagesMany: `{count} neue Nachrichten — zur neuesten springen`,
        emptyTitle: `Noch keine Nachrichten`,
        emptyDescription: `Schreib als Erstes etwas.`,
        today: `Heute`,
        yesterday: `Gestern`,
        attachmentsLabel: `Anhänge`,
        readByLabel: `Gelesen von {count}`,
        composerHint: `Enter zum Senden · Umschalt+Enter für Zeilenumbruch`,
        sendFailed: `Senden fehlgeschlagen — zum erneuten Versuch klicken`,
        sendFailedComposer: `Senden fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.`,
        moreActions: `Weitere Aktionen`,
        copyText: `Text kopieren`,
        copiedText: `Text kopiert`,
        info: `Info`,
        infoTitle: `Angaben zur Nachricht`,
        infoAuthor: `Von`,
        infoSent: `Gesendet`,
        infoEdited: `Bearbeitet`,
        infoStatus: `Zustellung`,
        infoStatusSending: `wird gesendet …`,
        infoStatusSent: `gesendet`,
        infoStatusFailed: `fehlgeschlagen`,
        infoAttachments: `Anhänge`,
        infoId: `Kennung`,
        select: `Auswählen`,
        selectedCount: `{n} ausgewählt`,
        cancelSelection: `Abbrechen`,
        transcribing: `Transkription läuft…`,
        transcriptEmpty: `keine Sprache erkannt`,
        callOutgoing: `Ausgehender Anruf · {duration}`,
        callIncoming: `Eingehender Anruf · {duration}`,
        callMissed: `Verpasster Anruf`,
        callDeclined: `Anruf abgelehnt`,
        callFailed: `Anruf nicht zustande gekommen`,
        callVideo: `Video`,
        transcriptUnavailable: `Transkription nicht verfügbar.`,
        transcriptInfo: `Über diese Transkription`,
        transcriptInfoBody: `Wir transkribieren Sprachnachrichten, damit sie alle auf einen Blick lesen können — kein erneutes Anhören nötig. Ist ein Wort falsch erkannt, kannst du es korrigieren.`,
        editTranscript: `Transkription bearbeiten`,
        openPreview: `Vorschau öffnen`,
        closePreview: `Schließen`,
        downloadOriginal: `Original herunterladen`,
        attachFiles: `Dateien anhängen`,
        recordVoice: `Sprachnachricht aufnehmen`,
        stopRecording: `Aufnahme beenden`,
        recording: `Aufnahme läuft…`,
        recordingStopped: `Aufnahme beendet`,
        removeAttachment: `Anhang entfernen`,
        attachmentTooLarge: `Datei ist zu groß.`,
        microphoneUnavailable: `Mikrofon nicht verfügbar.`,
        insertEmoji: `Emoji einfügen`
    },
    imageEditor: {
        editMenuLabel: `Bearbeitungsmenü`,
        imagePreviewLabel: `Bildvorschau`,
        resetEdits: `Bearbeitungen zurücksetzen`,
        resetZoom: `Zoom zurücksetzen`,
        zoomIn: `Vergrößern`,
        zoomOut: `Verkleinern`,
        exportImage: `Bild exportieren`,
        exportFailed: `Export fehlgeschlagen`,

        toolAdjustments: `Anpassungen`,
        toolStraighten: `Ausrichten`,
        toolCensor: `Zensieren`,
        toolSpot: `Fleckenentfernung`,

        exposureLabel: `Belichtung`,
        contrastLabel: `Kontrast`,
        saturationLabel: `Sättigung`,

        curvesChannelRgb: `RGB`,
        curvesChannelRed: `Rot`,
        curvesChannelGreen: `Grün`,
        curvesChannelBlue: `Blau`,
        curvesResetChannel: `Kanal zurücksetzen`,
        curvesResetAll: `Alle zurücksetzen`,
        curvesAddPoint: `Punkt hinzufügen`,
        curvesEditorAriaLabel: `Gradationskurve`,
        curvesPointAriaLabel: `Kurvenpunkt {index} von {total}`,

        rotationLabel: `Drehung`,
        autoStraighten: `Auto`,
        resetRotation: `Drehung zurücksetzen`,
        cropLabel: `Zuschneiden`,
        aspectLabel: `Seitenverhältnis`,
        aspectFree: `Frei`,
        aspectOriginal: `Original`,
        aspectSearch: `Verhältnis suchen …`,
        aspectEmpty: `Kein Verhältnis gefunden`,
        aspectCustomLabel: `Eigenes Verhältnis`,
        cropWidthAria: `Verhältnis Breite`,
        cropHeightAria: `Verhältnis Höhe`,
        resetCrop: `Zuschnitt zurücksetzen`,

        censorBlack: `Schwarz`,
        censorBlur: `Unschärfe`,
        toggleKind: `Schwarz/Unschärfe umschalten`,
        censorRemove: `Bereich entfernen`,
        censorRegionsLabel: `Zensierte Bereiche`,
        toolRect: `Rechteck`,
        toolBrush: `Pinsel`,
        brushSize: `Größe`,
        brushFeather: `Weiche Kante`,
        brushStrokesLabel: `Pinselstriche`,
        blurStrength: `Unschärfestärke`,

        spotHint: `Auf einen Fleck klicken; zu einer sauberen Stelle ziehen, um die Quelle zu wählen.`,
        spotHeal: `Reparieren`,
        spotClone: `Klonen`,
        spotVisualize: `Flecken sichtbar machen`,
        spotVisualizeAmount: `Kontrast`,
        spotAutoDetect: `Flecken automatisch erkennen`,
        spotDetectFailed: `Flecken konnten nicht erkannt werden`,
        spotsLabel: `Fleckenkorrekturen`
    },
    videoViewer: {
        play: `Abspielen`,
        pause: `Pause`,
        mute: `Stummschalten`,
        unmute: `Stummschaltung aufheben`,
        volume: `Lautstärke`,
        seek: `Suchen`,
        playerControls: `Player-Steuerung`,
        seekTo: `Springe zu`,
        quality: `Qualität`,
        qualityAuto: `Auto`,
        captions: `Untertitel`,
        captionsOff: `Aus`,
        playbackRate: `Wiedergabegeschwindigkeit`,
        pictureInPicture: `Bild-in-Bild`,
        fullscreen: `Vollbild`,
        exitFullscreen: `Vollbild verlassen`,
        autoplayNext: `Automatisch weiter`,
        skipAheadSeconds: `+{seconds} s`,
        skipBackSeconds: `−{seconds} s`,
        showControls: `Steuerung anzeigen`,
        errorTitle: `Wiedergabe fehlgeschlagen`,
        errorRetry: `Erneut versuchen`,
        errorShaka: `Shaka-Fehler (Code {code}, Kategorie {category})`,
        errorMedia: `Medienwiedergabe fehlgeschlagen (Code {code})`,
        errorUnknown: `Unbekannter Wiedergabefehler`,
        loading: `Lädt…`
    },
    imageViewer: {
        loadError: `Bild konnte nicht geladen werden`
    },
    image360Viewer: {
        label: `360°-Panorama`,
        loadError: `Panorama konnte nicht geladen werden`
    },
    audioPlayer: {
        play: `Abspielen`,
        pause: `Pause`,
        mute: `Stummschalten`,
        unmute: `Stummschaltung aufheben`,
        volume: `Lautstärke`,
        seek: `Suchen`,
        seekTo: `Springe zu`,
        skipBackward: `Zurückspringen`,
        skipForward: `Vorspringen`,
        playbackRate: `Wiedergabegeschwindigkeit`,
        download: `Herunterladen`,
        errorTitle: `Wiedergabe fehlgeschlagen`,
        errorRetry: `Erneut versuchen`,
        loading: `Lädt…`,
        waveform: `Wellenform`
    },
    shareDialog: {
        titlePrefix: `Teilen`,
        subjectHeading: `Teilen mit`,
        subjectTabUser: `Benutzer`,
        subjectTabUserGroup: `Benutzergruppe`,
        subjectTabPublic: `Jeder mit dem Link`,
        subjectTabServerMember: `Jeder auf diesem Server`,
        subjectPickerPlaceholder: `Suchen…`,
        subjectPickerEmpty: `Kein Treffer.`,
        subjectPickerTriggerEmpty: `Auswählen…`,
        publicCardTitle: `Öffentlicher Zugriff`,
        publicCardBody:
            `Jeder – angemeldet oder nicht – erhält die untenstehenden Aktionen. Nur verwenden, wenn die Ressource für das offene Internet bestimmt ist.`,
        serverMemberCardTitle: `Jeder angemeldete Benutzer`,
        serverMemberCardBody:
            `Jedes authentifizierte Mitglied dieses Servers erhält die untenstehenden Aktionen. Anonyme Besucher nicht.`,
        actionsHeading: `Gewähren`,
        effectHeading: `Effekt`,
        effectAllow: `Erlauben`,
        effectDeny: `Verweigern (Override)`,
        errorPickSubject: `Wähle aus, mit wem geteilt werden soll.`,
        errorPickAction: `Gewähre mindestens eine Aktion.`,
        noSubjectsAvailable:
            `Nichts zum Teilen – keine Benutzer, Gruppen oder Sentinels übergeben.`,
        cancel: `Abbrechen`,
        submit: `Teilen`,
        submitting: `Wird geteilt…`
    },
    primaryMenu: {
        loggedInAs: `Angemeldet als`,
        copyUserId: {
            label: `Benutzer ID kopieren`,
            title: `Benutzer ID in die Zwischenablage kopieren`,
            copied: `Kopiert`
        },
        profile: `Profil`,
        language: `Sprache`,
        login: `Anmelden`,
        logout: `Abmelden`,
        theme: `Design`,
        openMenu: `Menü öffnen`,
        switchUser: `Benutzer wechseln`,
        developerTools: `Entwicklerwerkzeuge`,
        developer: `Entwickler`
    },
    searchSelectPicker: {
        placeholder: `Suchen…`,
        emptyText: `Keine Ergebnisse`,
        triggerTitle: `Auswählen`
    },
    languagePicker: {
        title: `Sprachauswahl`,
        noLanguageFound: `Keine Sprache gefunden`,
        selectLanguage: `Sprache auswählen`,
        systemLanguage: `(System)`
    },
    themePicker: {
        title: `Theme-Auswahl`,
        selectTheme: `Design auswählen`,
        noThemeFound: `Kein Design gefunden`,
        systemThemeDark: `dunkel`,
        systemThemeLight: `hell`
    },
    codeThemePicker: {
        title: `Code-Theme-Auswahl`,
        label: `Code-Design`,
        selectCodeTheme: `Code-Design auswählen`,
        noCodeThemeFound: `Kein Code-Design gefunden`
    },
    mapStylePicker: {
        title: `Kartenstil-Auswahl`,
        label: `Kartenstil`,
        selectMapStyle: `Kartenstil auswählen`,
        noMapStyleFound: `Kein Kartenstil gefunden`
    },
    map: {
        zoomIn: `Vergrößern`,
        zoomOut: `Verkleinern`,
        resetBearing: `Ausrichtung auf Norden zurücksetzen`,
        resetBearingAria: `Kompass — Ausrichtung auf Norden zurücksetzen`,
        show3DBuildings: `3D-Gebäude anzeigen`,
        hide3DBuildings: `3D-Gebäude ausblenden`,
        showYourLocation: `Deinen Standort anzeigen`,
        recenterOnLocation: `Auf deinen Standort zentrieren`,
        recenterHint: `Auf deinen Standort zentrieren`,
        waitingForFix: `Warte auf Standortbestimmung…`,
        stopTracking: `Standortanzeige beenden`,
        yourLocation: `Dein Standort`,
        attribution: `Kartenattribution`,
        showAttribution: `Kartenattribution anzeigen`,
        hideAttribution: `Kartenattribution ausblenden`,
        loadError: `Karte konnte nicht geladen werden`,
        containerMissing: `Kartencontainer fehlt`,
        noStyleAvailable: `Kein Kartenstil verfügbar`
    },
    locationPicker: {
        emptyHint: `Auf die Karte klicken, um einen Ort zu wählen`,
        clear: `Gewählten Ort löschen`,
        latitude: `Breitengrad`,
        longitude: `Längengrad`
    },
    optionPicker: {
        trigger: `Optionen`,
        empty: `Keine Optionen verfügbar`
    },
    settings: {
        title: `Einstellungen`,
        description: `Alle Einstellungen an einem Ort verwalten`,
        formTab: `Formular`,
        jsonTab: `JSON`,
        save: `Speichern`,
        reset: `Zurücksetzen`,
        invalidJson: `Ungültiges JSON`,
        sections: {
            appearance: `Erscheinungsbild`,
            language: `Sprache`,
            codeEditor: `Code-Editor`,
            notifications: `Benachrichtigungen`,
            map: `Karte`,
            units: `Einheiten`
        },
        labels: {
            theme: `Design`,
            language: `Sprache`,
            codeTheme: `Code-Design`,
            showWhitespace: `Leerzeichen anzeigen`,
            wrap: `Lange Zeilen umbrechen`,
            showLineNumbers: `Zeilennummern anzeigen`,
            bracketPairColorization: `Klammerpaare einfärben`,
            toastPosition: `Toast-Position`,
            mapStyle: `Kartenstil`,
            temperatureUnit: `Temperatureinheit`
        },
        toastPositions: {
            topLeft: `Oben links`,
            topCenter: `Oben mittig`,
            topRight: `Oben rechts`,
            bottomLeft: `Unten links`,
            bottomCenter: `Unten mittig`,
            bottomRight: `Unten rechts`
        },
        temperatureUnits: {
            celsius: `Celsius (°C)`,
            fahrenheit: `Fahrenheit (°F)`,
            kelvin: `Kelvin (K)`
        },
        /** Fallback-Label im `<SettingsPanel>` für App-registrierte
         * Settings, deren Schema-Eintrag kein `group` deklariert hat. */
        appSectionDefaultGroup: `Weitere`
    },
    keyboardShortcuts: {
        label: `Tastenkombinationen`,
        title: `Tastenkombinationen`,
        resetAll: `Alle zurücksetzen`,
        edit: `Bearbeiten`,
        reset: `Zurücksetzen`,
        delete: `Löschen`,
        searchPlaceholder: `Aktionen suchen...`,
        searchAriaLabel: `Aktionen suchen`,
        actionNotFound: `Aktion nicht gefunden`,
        noActionsFound: `Keine Aktionen gefunden, die zu "{searchQuery}" passen`,
        addHotkeyButton: `Tastenkombination hinzufügen`,
        hotkeyDialog: {
            editTitle: `Tastenkombination bearbeiten`,
            addTitle: `Neue Tastenkombination hinzufügen`,
            editDescription:
                `Drücke die Tastenkombination, die du für diese Aktion verwenden möchtest.`,
            addDescription: `Neue Tastenkombination hinzufügen für`,
            pressKeys: `Tasten drücken...`,
            cancel: `Abbrechen`,
            save: `Speichern`,
            addHotkey: `Tastenkombination hinzufügen`,
            keyAlreadyInUse: `Diese Tastenkombination wird bereits von "{action}" verwendet`,
            recordingFieldAriaLabel: `Tastenkombination aufzeichnen`
        }
    },
    consoleManager: {
        split: `Teilen`,
        kill: `Beenden`,
        rename: `Umbenennen`,
        splitTerminal: `Terminal teilen`,
        killTerminal: `Terminal beenden`,
        moveUp: `Nach oben`,
        moveDown: `Nach unten`,
        newConsole: `Neu: {label}`,
        openNewConsoleOfType: `Neue Konsole eines bestimmten Typs öffnen`,
        noTerminals: `Keine Terminals`,
        noTerminalsOpen: `Keine Terminals geöffnet — mit + eines starten.`,
        renameTerminal: `Terminalname`
    },
    dateTimePicker: {
        ariaLabel: `Datum und Uhrzeit`,
        timezoneLabel: `Zeitzone`,
        hours: `Stunden`,
        minutes: `Minuten`,
        seconds: `Sekunden`,
        startLabel: `Start`,
        endLabel: `Ende`,
        startTimeLabel: `Startzeit`,
        endTimeLabel: `Endzeit`,
        startAriaLabel: `Startdatum und -uhrzeit`,
        endAriaLabel: `Enddatum und -uhrzeit`,
        openCalendar: `Kalender öffnen`,
        confirmInput: `Datumseingabe bestätigen`,
        selectTimezone: `Zeitzone auswählen …`,
        searchTimezone: `Zeitzone suchen …`,
        noTimezoneFound: `Keine Zeitzone gefunden.`,
        duration: {
            format: `{days}, {nights}`,
            dayOne: `{count} Tag`,
            dayOther: `{count} Tage`,
            nightOne: `{count} Nacht`,
            nightOther: `{count} Nächte`
        },
        errors: {
            invalidInput: `Gib ein gültiges Datum mit Uhrzeit ein`,
            endBeforeStart: `Das Ende muss am oder nach dem Start liegen`
        }
    },
    datePicker: {
        ariaLabel: `Datum`,
        clearDate: `Datum löschen`,
        errors: {
            invalidInput: `Gib ein gültiges Datum ein`
        }
    },
    timeline: {
        resetZoom: `Zoom zurücksetzen`,
        panLeft: `Nach links verschieben`,
        panRight: `Nach rechts verschieben`,
        zoomIn: `Vergrößern`,
        zoomOut: `Verkleinern`,
        scrubber: `Zeitleisten-Regler – ziehen zum Verschieben, an den Rändern ziehen zum Zoomen`,
        leftHandle: `Von links vergrößern (Zoom)`,
        rightHandle: `Von rechts vergrößern (Zoom)`
    },
    calendar: {
        yearPicker: `Jahresauswahl`,
        selectYear: `Jahr auswählen`,
        previousYears: `Vorherige Jahre`,
        nextYears: `Nächste Jahre`,
        closeYearPicker: `Jahresauswahl schließen`
    },
    command: {
        searchLabel: `Suchen`,
        menuTitle: `Befehlsmenü`
    },
    ui: {
        close: `Schließen`,
        toggleSidebar: `Seitenleiste umschalten`,
        sidebarTitle: `Seitenleiste`,
        sidebarDescription: `Zeigt die mobile Seitenleiste an.`,
        dragToResize: `Ziehen oder mit den Pfeiltasten anpassen · Doppelklick zum Zurücksetzen`,
        noRows: `Keine Zeilen`
    },
    scheduler: {
        ariaLabel: `Terminkalender`,
        today: `Heute`,
        previous: `Zurück`,
        next: `Weiter`,
        addEvent: `Termin hinzufügen`,
        allDay: `Ganztägig`,
        noEvents: `Keine Termine`,
        moreEvents: `+{count} weitere`,
        weekAbbrev: `KW`,
        views: { month: `Monat`, week: `Woche`, day: `Tag`, agenda: `Agenda` }
    },
    floorplanEditor: {
        ariaLabel: `Grundriss-Editor`,
        tools: {
            select: `Auswählen`,
            pan: `Verschieben`,
            wall: `Wand`,
            zone: `Bereich`,
            stairs: `Treppe`,
            door: `Tür`,
            window: `Fenster`,
            fixture: `Objekt`,
            calibrate: `Maßstab kalibrieren`
        },
        kinds: {
            wall: `Wand`,
            door: `Tür`,
            window: `Fenster`,
            zone: `Bereich`,
            stairs: `Treppe`,
            fixture: `Objekt`,
            custom: `Element`
        },
        elementsPanel: {
            heading: `Elemente`,
            empty: `Noch keine Elemente auf dieser Ebene.`,
            deleteElement: `{label} löschen`,
            background: `Hintergrundbild`
        },
        inspector: {
            empty: `Element auswählen, um es zu bearbeiten.`,
            multiple: `{count} Elemente ausgewählt`,
            label: `Bezeichnung`,
            thickness: `Dicke (m)`,
            height: `Höhe (m)`,
            baseHeight: `Basishöhe (m)`,
            width: `Breite (m)`,
            sillHeight: `Brüstungshöhe (m)`,
            hinge: `Anschlag`,
            hingeStart: `Anfang`,
            hingeEnd: `Ende`,
            swingSide: `Öffnet nach`,
            swingLeft: `Links`,
            swingRight: `Rechts`,
            directionDeg: `Richtung (°)`,
            steps: `Stufen`,
            targetLevel: `Führt zu Ebene`,
            none: `keine`,
            opacity: `Deckkraft`,
            deleteSelection: `Auswahl löschen`
        },
        levels: {
            heading: `Ebene`,
            add: `Ebene hinzufügen`,
            remove: `Ebene löschen`,
            defaultName: `Ebene {n}`
        },
        topBar: {
            zoomIn: `Vergrößern`,
            zoomOut: `Verkleinern`,
            fit: `Ansicht einpassen`,
            undo: `Rückgängig`,
            redo: `Wiederholen`,
            togglePanel: `Seitenleiste umschalten`
        },
        calibration: {
            hint: `Zwei Punkte mit bekanntem Abstand anklicken (Esc bricht ab).`,
            title: `Maßstab festlegen`,
            body: `Wie weit liegen die beiden markierten Punkte in Wirklichkeit auseinander?`,
            distance: `Abstand (m)`,
            apply: `Übernehmen`,
            tooClose: `Die beiden Punkte liegen zu nah beieinander.`
        },
        background: {
            calibrate: `Maßstab kalibrieren`,
            remove: `Hintergrund entfernen`
        },
        draft: {
            finish: `Fertig`,
            cancel: `Abbrechen`
        },
        invalidOpening: `Diese Öffnung passt nicht in ihr Wandsegment.`,
        undoTargetMissing: `Das Dokument hat sich geändert — dieser Schritt ist nicht mehr anwendbar.`
    },
    actions: {
        "floorplanEditor.cmd.addElements": `{count} Element(e) hinzufügen`,
        "floorplanEditor.cmd.removeElements": `{count} Element(e) löschen`,
        "floorplanEditor.cmd.moveElements": `{count} Element(e) verschieben`,
        "floorplanEditor.cmd.moveVertex": `Eckpunkt verschieben`,
        "floorplanEditor.cmd.moveOpening": `Öffnung verschieben`,
        "floorplanEditor.cmd.updateProperties": `Eigenschaften ändern`,
        "floorplanEditor.cmd.addLevel": `Ebene hinzufügen`,
        "floorplanEditor.cmd.removeLevel": `Ebene löschen`,
        "floorplanEditor.cmd.setBackground": `Hintergrund ändern`,
        [CoreActionIds.OPEN_COMMAND_PALETTE]: `Befehlspalette öffnen`,
        [CoreActionIds.OPEN_KEYBOARD_SHORTCUTS]: `Tastenkombinationen öffnen`,
        [CoreActionIds.OPEN_LANGUAGE_SETTINGS]: `Spracheinstellungen öffnen`,
        [CoreActionIds.OPEN_THEME_SELECTOR]: `Theme-Auswahl öffnen`,
        [CoreActionIds.OPEN_PRIMARY_MENU]: `Hauptmenü öffnen`,
        [CoreActionIds.LOGIN]: `Anmelden`,
        [CoreActionIds.LOGOUT]: `Abmelden`,
        [CoreActionIds.OPEN_DEV_TOOLS]: `Entwicklerwerkzeuge öffnen`,
        [CoreActionIds.OPEN_CODE_THEME_SELECTOR]: `Code-Design-Auswahl öffnen`,
        [CoreActionIds.OPEN_SETTINGS]: `Einstellungen öffnen`,
        [CoreActionIds.UNDO]: `Rückgängig`,
        [CoreActionIds.REDO]: `Wiederholen`,
        [CoreActionIds.OPEN_HISTORY]: `Aktionsverlauf öffnen`,
        [CoreActionIds.SET_THEME]: `Theme auf {themeId} setzen`,
        [CoreActionIds.REPLACE_SETTINGS_BLOB]: `Einstellungen ersetzen`
    },
    actionHistory: {
        undoFailed: `Rückgängig fehlgeschlagen: {error}`,
        undoNoHandler: `Aktion nicht verfügbar — kann nicht rückgängig gemacht werden`,
        undoDropped: `Rückgängig machen nach {n} Versuchen fehlgeschlagen — Eintrag entfernt`,
        auditPersistenceDisabled: `Speicherkontingent erreicht — Verlauf wird nicht gespeichert`
    },
    actionTooltips: {
        alreadyLoggedIn: `Bereits angemeldet`,
        notLoggedIn: `Nicht angemeldet`,
        nothingToUndo: `Nichts zum Rückgängigmachen`,
        nothingToRedo: `Nichts zum Wiederherstellen`
    },
    historyPanel: {
        title: `Aktionsverlauf`,
        emptyState: `Noch keine Aktionen`,
        searchPlaceholder: `Suchen…`,
        categoryFilter: `Nach Kategorie filtern`,
        undoToHere: `Bis hierhin rückgängig`,
        clearButton: `Verlauf löschen`,
        clearConfirmation: `Gesamten Verlauf löschen? Nicht widerrufbar.`,
        unknownAction: `Unbekannte Aktion`,
        otherTab: `Aus anderem Tab`
    },
    commandPalette: {
        placeholder: `Befehl eingeben oder suchen...`,
        noResults: `Keine Ergebnisse gefunden.`,
        suggestions: `Vorschläge`,
        recentCommands: `Zuletzt verwendet`
    },
    modalHandler: {
        imperative: {
            confirmDefault: `Bestätigen`,
            cancelDefault: `Abbrechen`,
            dismissDefault: `OK`,
            validationFallback: `Ungültiger Wert`,
            severityInfo: `Info:`,
            severityWarning: `Warnung:`,
            severityError: `Fehler:`,
            severitySuccess: `Erfolg:`
        }
    },
    devPanel: {
        tasks: {
            title: `Aufgaben`,
            description: `Entwicklungsaufgaben suchen, ausführen und überwachen`,
            searchPlaceholder: `Aufgaben durchsuchen...`,
            runAllTitle: `Alle Aufgaben ausführen`,
            runAllButton: `Alle Aufgaben ausführen`,
            running: `Wird ausgeführt...`,
            individualTitle: `Einzelne Aufgaben`,
            noTasksFound: `Keine Aufgaben gefunden, die zu „{query}“ passen`,
            tasksCount: `{count} Aufgaben`,
            emptyTitle: `Keine Aufgaben registriert`,
            emptyDescription: `Registriere Entwicklungsaufgaben über die {prop}-Eigenschaft an <MowsProvider>.`,
            runLabel: `Aufgabe ausführen`
        },
        apiTests: {
            title: `API-Tests`,
            description: `API-Integrationstests suchen, ausführen und überwachen`,
            searchPlaceholder: `Tests durchsuchen...`,
            runAllTitle: `Alle Tests ausführen`,
            runAllButton: `Alle Tests ausführen`,
            running: `Wird ausgeführt...`,
            individualTitle: `Einzelne Tests`,
            noTestsFound: `Keine Tests gefunden, die zu „{query}“ passen`,
            testsCount: `{count} Tests`,
            emptyTitle: `Keine API-Tests registriert`,
            emptyDescription: `Registriere API-Tests über die {prop}-Eigenschaft an <MowsProvider>.`,
            runLabel: `Test ausführen`,
            runModeLabel: `Ausführungsmodus`,
            runMode: {
                sequential: `Sequenziell (nacheinander)`,
                parallel: `Parallel (gleichzeitig)`
            }
        },
        status: {
            idle: `Bereit`,
            running: `Läuft`,
            success: `Erfolgreich`,
            error: `Fehler`
        }
    },
    loggingConfig: {
        title: `Logging-Konfiguration`,
        description: `Log-Level und dateispezifische Filter konfigurieren`,
        defaultLevel: `Standard-Log-Level`,
        fileFilters: `Dateispezifische Filter`,
        noFileFilters: `Keine dateispezifischen Filter konfiguriert`,
        addFileFilter: `Dateifilter hinzufügen`,
        filePatternPlaceholder: `z.B. HotkeyManager, FileViewer`,
        logLevel: `Log-Level`,
        remove: `Entfernen`,
        add: `Hinzufügen`
    },
    devTools: {
        title: `Entwicklerwerkzeuge`,
        description: `Entwicklungsaufgaben, API-Tests und Logging-Konfiguration`
    },
    resourceList: {
        reload: `Neu laden`,
        crossListDoesNotAcceptDrops: `Diese Liste nimmt diese Elemente nicht an`,
        emptyTitle: `Noch nichts vorhanden`,
        emptyDescription: `Es sind keine Einträge vorhanden.`,
        listLabel: `Ressourcenliste`,
        sortColumnLabel: `sortierbar`,
        sortedAscending: `aufsteigend sortiert`,
        sortedDescending: `absteigend sortiert`,
        columnsHeader: `Spalten`,
        columnLayoutName: `Spalten`,
        gridLayoutName: `Raster`,
        selectAll: `Alle auswählen`,
        selectRow: `Zeile auswählen`,
        gridColumnCount: `Spalten pro Zeile`
    },
    errorBoundary: {
        title: `Etwas ist schiefgelaufen`,
        tryAgain: `Erneut versuchen`,
        somethingWentWrong: `Etwas ist schiefgelaufen`
    },
    buttonSelect: {
        groupLabel: `Schaltflächengruppe`
    },
    pageIndex: {
        heading: `Auf dieser Seite`,
        ariaLabel: `Auf dieser Seite`
    },
    expandableCode: {
        expand: `Ausklappen`,
        collapse: `Einklappen`
    },
    codeSnippet: {
        blockAriaLabel: `Codeausschnitt`
    },
    keyComboRecorder: {
        heading: `Tastenkombinationen aufzeichnen`,
        hint: `Klicke auf „Aufzeichnung starten“ und drücke dann beliebige Kombinationen auf deiner Tastatur — jeder Tastendruck wird der Liste unten angehängt. Auch eine allein losgelassene Modifikator-Taste (z. B. nur Umschalt) wird erfasst. Drücke Esc (oder klicke „Aufzeichnung stoppen“), wenn du fertig bist.`,
        start: `Aufzeichnung starten`,
        stop: `Aufzeichnung stoppen`,
        clear: `Leeren`,
        listening: `Lausche — drücke eine beliebige Tastenkombination, Esc zum Stoppen…`,
        captured: `Erfasst`
    },
    keys: {
        ctrl: `Strg`,
        alt: `Alt`,
        altgr: `Alt Gr`,
        fn: `Fn`,
        shift: `Umschalt`,
        meta: `Win`,
        command: `Befehl`,
        enter: `Eingabe`,
        esc: `Esc`,
        tab: `Tab`,
        space: `Leertaste`,
        backspace: `Rücktaste`,
        capsLock: `Feststelltaste`,
        del: `Entf`,
        insert: `Einfg`,
        home: `Pos1`,
        end: `Ende`,
        pageUp: `Bild`,
        pageDown: `Bild`,
        pause: `Pause`,
        scrollLock: `Rollen`,
        numLock: `Num`,
        printScreen: `Druck`,
        arrowUp: `Pfeil hoch`,
        arrowDown: `Pfeil runter`,
        arrowLeft: `Pfeil links`,
        arrowRight: `Pfeil rechts`,
        menu: `Menü`
    }
};

export default translation;
