/**
 * Translation slice for the DevToolsPanel example.
 *
 * Owns the type and both locale literals for the panel's doc page +
 * example modes. Keeps strings out of the global `Translation` schema —
 * `src/languages.ts` references this slice once, and the locale files
 * register the en + de literals.
 */

export interface DevToolsPanelTranslation {
    default: { title: string; description: string };
    empty: { title: string; description: string };
    rtl: { title: string; description: string };
    doc: {
        installation: {
            title: string;
            commandTab: string;
            manualTab: string;
            manualStep1: string;
            manualStep2: string;
            manualStep3: string;
        };
        examples: {
            title: string;
            default: { title: string; description: string };
            empty: { title: string; description: string };
        };
        usage: { title: string; body: string };
        composition: { title: string; body: string };
        rtl: { title: string; body: string };
        definedBehaviour: {
            title: string;
            intro: string;
            verifiedBy: string;
            statements: {
                threeSections: string;
                emptyState: string;
                countInterpolates: string;
                searchFilters: string;
                runSuccess: string;
                runError: string;
                runAll: string;
                sequentialOrder: string;
                parallelOrder: string;
                contextConfig: string;
            };
        };
        apiReference: { title: string; intro: string };
    };
}

export const devToolsPanelEn: DevToolsPanelTranslation = {
    default: {
        title: `Default`,
        description: `A populated panel — a handful of demo tasks and API tests. Each row has a Run button and a live status badge; the third API test fails on purpose so the error status and its inline message are visible. Logging config sits at the bottom.`
    },
    empty: {
        title: `Empty`,
        description: `An unconfigured panel: both sections render their empty state explaining how to register runnables via the \`devTools\` prop on \`<MowsProvider>\`. The logging section still renders.`
    },
    rtl: {
        title: `Right-to-left`,
        description: `The same panel under \`dir="rtl"\`. Row content uses flex gap, not directional margins, so everything mirrors without a layout fix.`
    },
    doc: {
        installation: {
            title: `Installation`,
            commandTab: `Command`,
            manualTab: `Manual`,
            manualStep1: `Install the package.`,
            manualStep2: `Register tasks and API tests via the \`devTools\` prop on \`<MowsProvider>\`. The panel is mounted by \`<ModalHandler>\` under the \`devTools\` modal key and opened via \`mows.developer.openDevTools\`.`,
            manualStep3: `Open the panel from the primary menu's "Developer Tools" entry, the command palette, or by dispatching \`CoreActionIds.OPEN_DEV_TOOLS\`.`
        },
        examples: {
            title: `Examples`,
            default: {
                title: `Populated panel`,
                description: `Demo tasks and API tests, including one that fails to show the error state.`
            },
            empty: {
                title: `Empty state`,
                description: `Nothing registered — both sections show a registration hint.`
            }
        },
        usage: {
            title: `Usage`,
            body: `Register runnables via \`<MowsProvider devTools={…}>\` and open the panel with \`CoreActionIds.OPEN_DEV_TOOLS\`. Each runnable's \`run\` may be sync or async; a rejected promise surfaces as the error status without crashing the panel.`
        },
        composition: {
            title: `Composition`,
            body: `\`<DevToolsPanel>\` is mounted by \`<ModalHandler>\` under the \`devTools\` modal key, so apps register runnables on \`<MowsProvider>\` and get the modal for free. An app can also replace the whole modal via ModalHandler's \`extraModals\` — extra entries win over core ones for the same key.`
        },
        rtl: {
            title: `Right-to-left`,
            body: `Layout is direction-agnostic — row content is laid out with flex gap, not directional margins, so the panel mirrors correctly under \`dir="rtl"\`.`
        },
        definedBehaviour: {
            title: `Defined behaviour`,
            intro: `Each statement below is verified by a test in the linked file.`,
            verifiedBy: `Verified by`,
            statements: {
                threeSections: `Renders the Tasks, API Tests, and Logging sections.`,
                emptyState: `Renders an empty state per section when nothing is registered, hinting the \`devTools\` prop.`,
                countInterpolates: `The per-section count key interpolates the number of visible runnables.`,
                searchFilters: `The search box filters runnables; a no-match search shows the query in the empty copy.`,
                runSuccess: `Running a runnable transitions it idle → running → success when \`run\` resolves.`,
                runError: `A rejecting runnable shows the error status and its message inline.`,
                runAll: `"Run All" runs every visible runnable in the section.`,
                sequentialOrder: `Sequential mode does not start test B before test A resolves.`,
                parallelOrder: `Parallel mode starts every test before any of them resolves.`,
                contextConfig: `Reads runnables from the \`devTools\` context config when no prop override is given.`
            }
        },
        apiReference: {
            title: `API reference`,
            intro: `The panel reads the \`devTools\` config from the surrounding \`<MowsProvider>\`. The \`tasks\` / \`apiTests\` props override that config (used by these docs examples).`
        }
    }
};

export const devToolsPanelDe: DevToolsPanelTranslation = {
    default: {
        title: `Standard`,
        description: `Ein bestücktes Panel — einige Demo-Aufgaben und API-Tests. Jede Zeile hat einen Ausführen-Knopf und ein Live-Status-Badge; der dritte API-Test schlägt absichtlich fehl, damit der Fehlerstatus und seine Inline-Meldung sichtbar sind. Die Logging-Konfiguration liegt unten.`
    },
    empty: {
        title: `Leer`,
        description: `Ein unkonfiguriertes Panel: Beide Abschnitte zeigen ihren Leerzustand mit dem Hinweis, wie sich Runnables über die \`devTools\`-Eigenschaft an \`<MowsProvider>\` registrieren lassen. Der Logging-Abschnitt wird weiterhin gerendert.`
    },
    rtl: {
        title: `Rechts-nach-links`,
        description: `Dasselbe Panel unter \`dir="rtl"\`. Zeileninhalte nutzen Flex-Gap statt direktionaler Margins, daher spiegelt alles ohne Layout-Korrektur.`
    },
    doc: {
        installation: {
            title: `Installation`,
            commandTab: `Befehl`,
            manualTab: `Manuell`,
            manualStep1: `Paket installieren.`,
            manualStep2: `Aufgaben und API-Tests über die \`devTools\`-Eigenschaft an \`<MowsProvider>\` registrieren. Das Panel wird vom \`<ModalHandler>\` unter dem \`devTools\`-Schlüssel gerendert und über \`mows.developer.openDevTools\` geöffnet.`,
            manualStep3: `Das Panel über den Eintrag „Entwicklerwerkzeuge" im Hauptmenü, die Befehlspalette oder durch Auslösen von \`CoreActionIds.OPEN_DEV_TOOLS\` öffnen.`
        },
        examples: {
            title: `Beispiele`,
            default: {
                title: `Bestücktes Panel`,
                description: `Demo-Aufgaben und API-Tests, inklusive einem, der fehlschlägt, um den Fehlerzustand zu zeigen.`
            },
            empty: {
                title: `Leerzustand`,
                description: `Nichts registriert — beide Abschnitte zeigen einen Registrierungshinweis.`
            }
        },
        usage: {
            title: `Verwendung`,
            body: `Runnables über \`<MowsProvider devTools={…}>\` registrieren und das Panel mit \`CoreActionIds.OPEN_DEV_TOOLS\` öffnen. Das \`run\` eines Runnables kann synchron oder asynchron sein; ein abgelehntes Promise erscheint als Fehlerstatus, ohne das Panel abstürzen zu lassen.`
        },
        composition: {
            title: `Komposition`,
            body: `\`<DevToolsPanel>\` wird vom \`<ModalHandler>\` unter dem \`devTools\`-Schlüssel gerendert, sodass Apps Runnables am \`<MowsProvider>\` registrieren und das Modal kostenlos erhalten. Eine App kann das gesamte Modal auch über die \`extraModals\` des ModalHandlers ersetzen — Zusatzeinträge gewinnen für denselben Schlüssel gegen die Kern-Einträge.`
        },
        rtl: {
            title: `Rechts-nach-links`,
            body: `Layout ist richtungsneutral — Zeileninhalte nutzen Flex-Gap statt direktionaler Margins, daher spiegelt das Panel unter \`dir="rtl"\` korrekt.`
        },
        definedBehaviour: {
            title: `Definiertes Verhalten`,
            intro: `Jede Aussage unten ist durch einen Test in der verlinkten Datei abgedeckt.`,
            verifiedBy: `Abgesichert von`,
            statements: {
                threeSections: `Rendert die Abschnitte Aufgaben, API-Tests und Logging.`,
                emptyState: `Rendert je Abschnitt einen Leerzustand, wenn nichts registriert ist, mit Hinweis auf die \`devTools\`-Eigenschaft.`,
                countInterpolates: `Der Zähler-Schlüssel je Abschnitt interpoliert die Anzahl der sichtbaren Runnables.`,
                searchFilters: `Die Suchbox filtert Runnables; eine treffer­lose Suche zeigt die Anfrage im Leertext.`,
                runSuccess: `Das Ausführen eines Runnables wechselt idle → running → success, wenn \`run\` erfüllt wird.`,
                runError: `Ein ablehnendes Runnable zeigt den Fehlerstatus und seine Meldung inline.`,
                runAll: `„Alle ausführen" führt jedes sichtbare Runnable im Abschnitt aus.`,
                sequentialOrder: `Der sequenzielle Modus startet Test B nicht, bevor Test A erfüllt ist.`,
                parallelOrder: `Der parallele Modus startet jeden Test, bevor irgendeiner erfüllt ist.`,
                contextConfig: `Liest Runnables aus der \`devTools\`-Kontext-Konfiguration, wenn keine Prop-Überschreibung angegeben ist.`
            }
        },
        apiReference: {
            title: `API-Referenz`,
            intro: `Das Panel liest die \`devTools\`-Konfiguration aus dem umgebenden \`<MowsProvider>\`. Die Props \`tasks\` / \`apiTests\` überschreiben diese Konfiguration (von diesen Docs-Beispielen genutzt).`
        }
    }
};
