import type { ExampleStrings } from "../harness/types";

export interface FloorplanEditorTranslation {
    default: ExampleStrings;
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
            default: ExampleStrings;
        };
        usage: { title: string; body: string };
        composition: { title: string; body: string };
        definedBehaviour: {
            title: string;
            intro: string;
            verifiedBy: string;
            statements: {
                rendersStage: string;
                wheelZoom: string;
                panTool: string;
                middleDrag: string;
                spacePan: string;
                spacePanFocusGuard: string;
            };
        };
        apiReference: { title: string; intro: string };
    };
}

export const floorplanEditorEn: FloorplanEditorTranslation = {
    default: {
        title: `Default`,
        description: `A single ground-floor storey with a closed 10 × 7 m wall shell, a door, a window and a named zone. The document is controlled — every navigation gesture (wheel zoom, hand pan) is transient viewport state, while the walls, openings and zone live in the host's \`value\`.`
    },
    doc: {
        installation: {
            title: `Installation`,
            commandTab: `Command`,
            manualTab: `Manual`,
            manualStep1: `Install the package with your package manager.`,
            manualStep2: `Import the component and hold the floor-plan document in your own state.`,
            manualStep3: `Mount it inside a \`MowsProvider\` so the toolbar labels follow the active language.`
        },
        examples: {
            title: `Examples`,
            default: {
                title: `Default`,
                description: `A controlled document with a wall shell, a door, a window and a zone.`
            }
        },
        usage: {
            title: `Usage`,
            body: `\`FloorplanEditor\` is a controlled component: you own the \`FloorplanDocument\` and pass it as \`value\`, and every mutation arrives through \`onChange(next, change)\` for you to persist. Panning and zooming across the 100 × 100 m workspace is transient session state and never enters the document or the undo history.`
        },
        composition: {
            title: `Composition`,
            body: `Coordinates are level-local metres, y-down. A wall is a centreline polyline (or a closed room shell); doors and windows anchor to a wall via \`{ wallId, segment, offset }\` — metres from that segment's start vertex — so moving a wall vertex carries its openings along. Give the editor a sized container; it fills its parent.`
        },
        definedBehaviour: {
            title: `Defined behaviour`,
            intro: `Guarantees covered by the component's test suite.`,
            verifiedBy: `Verified by`,
            statements: {
                rendersStage: `Mounts the navigable stage with the select tool armed by default.`,
                wheelZoom: `The mouse wheel zooms at the cursor, keeping the world point under the pointer fixed.`,
                panTool: `The pan (hand) tool drag-pans the view by the dragged distance.`,
                middleDrag: `The middle mouse button pans from any tool without disarming the active tool.`,
                spacePan: `Holding Space turns any tool into a temporary hand and drag-pans the view.`,
                spacePanFocusGuard: `Space never starts a pan while an interactive control holds focus.`
            }
        },
        apiReference: {
            title: `API Reference`,
            intro: `A controlled editor: the host owns the document, the active level and (optionally) the selection.`
        }
    }
};

export const floorplanEditorDe: FloorplanEditorTranslation = {
    default: {
        title: `Standard`,
        description: `Ein einzelnes Erdgeschoss mit geschlossener 10 × 7 m Wandhülle, einer Tür, einem Fenster und einer benannten Zone. Das Dokument ist kontrolliert — jede Navigationsgeste (Rad-Zoom, Hand-Verschieben) ist flüchtiger Viewport-Zustand, während Wände, Öffnungen und Zone im \`value\` des Hosts liegen.`
    },
    doc: {
        installation: {
            title: `Installation`,
            commandTab: `Befehl`,
            manualTab: `Manuell`,
            manualStep1: `Installiere das Paket mit deinem Paketmanager.`,
            manualStep2: `Importiere die Komponente und halte das Grundriss-Dokument in deinem eigenen State.`,
            manualStep3: `Binde sie in einen \`MowsProvider\` ein, damit die Beschriftungen der Werkzeugleiste der aktiven Sprache folgen.`
        },
        examples: {
            title: `Beispiele`,
            default: {
                title: `Standard`,
                description: `Ein kontrolliertes Dokument mit Wandhülle, Tür, Fenster und Zone.`
            }
        },
        usage: {
            title: `Verwendung`,
            body: `\`FloorplanEditor\` ist eine kontrollierte Komponente: Du besitzt das \`FloorplanDocument\` und übergibst es als \`value\`, und jede Änderung kommt über \`onChange(next, change)\` zurück, damit du sie persistierst. Das Verschieben und Zoomen über den 100 × 100 m großen Arbeitsbereich ist flüchtiger Sitzungszustand und landet nie im Dokument oder in der Undo-Historie.`
        },
        composition: {
            title: `Komposition`,
            body: `Koordinaten sind ebenenlokale Meter, y nach unten. Eine Wand ist ein Mittellinien-Polygonzug (oder eine geschlossene Raumhülle); Türen und Fenster verankern sich an einer Wand über \`{ wallId, segment, offset }\` — Meter ab dem Startpunkt des Segments —, sodass das Verschieben eines Wandpunkts seine Öffnungen mitnimmt. Gib dem Editor einen Container mit Höhe; er füllt sein Elternelement.`
        },
        definedBehaviour: {
            title: `Definiertes Verhalten`,
            intro: `Garantien, die die Testsuite der Komponente abdeckt.`,
            verifiedBy: `Verifiziert durch`,
            statements: {
                rendersStage: `Mountet die navigierbare Bühne mit standardmäßig aktiviertem Auswahl-Werkzeug.`,
                wheelZoom: `Das Mausrad zoomt an der Cursorposition und hält den Weltpunkt unter dem Zeiger fixiert.`,
                panTool: `Das Hand-Werkzeug verschiebt die Ansicht um die gezogene Distanz.`,
                middleDrag: `Die mittlere Maustaste verschiebt aus jedem Werkzeug heraus, ohne das aktive Werkzeug zu deaktivieren.`,
                spacePan: `Gedrückte Leertaste macht jedes Werkzeug zur temporären Hand und verschiebt die Ansicht.`,
                spacePanFocusGuard: `Die Leertaste startet kein Verschieben, während ein interaktives Bedienelement den Fokus hält.`
            }
        },
        apiReference: {
            title: `API-Referenz`,
            intro: `Ein kontrollierter Editor: Der Host besitzt das Dokument, die aktive Ebene und (optional) die Auswahl.`
        }
    }
};
