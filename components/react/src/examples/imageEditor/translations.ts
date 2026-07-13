/**
 * Translation slice for the imageEditor doc page + example.
 * Mirrors the ColorCurves slice shape (one feature owns its type + both locales).
 */

export interface ImageEditorTranslation {
    default: { title: string; description: string };
    doc: {
        installation: {
            title: string;
            commandTab: string;
            manualTab: string;
            manualStep1: string;
            manualStep2: string;
            manualStep3: string;
        };
        usage: { title: string; body: string };
        composition: { title: string; body: string };
        examples: {
            title: string;
            default: { title: string; description: string };
        };
        definedBehaviour: {
            title: string;
            intro: string;
            verifiedBy: string;
            statements: {
                rendersSurface: string;
                spotPanel: string;
                readOnlyHidesTools: string;
                stringsOverride: string;
                noEditOnMount: string;
            };
        };
        rtl: { title: string; body: string };
        apiReference: {
            title: string;
            intro: string;
            props: {
                source: string;
                edits: string;
                onEditsChange: string;
                readOnly: string;
                onExport: string;
                onError: string;
                exportMime: string;
                exportQuality: string;
                strings: string;
                storageNamespace: string;
                className: string;
            };
        };
    };
}

export const imageEditorEn: ImageEditorTranslation = {
    default: {
        title: `Photo editor`,
        description: `A complete, offline non-destructive editor: adjustments + tone curves, straighten + crop, censor (rectangle / soft brush), and Lightroom-style spot removal / heal. Everything renders and exports client-side — pass an image in, get edits + an exported blob out.`,
    },
    doc: {
        installation: {
            title: `Installation`,
            commandTab: `Command`,
            manualTab: `Manual`,
            manualStep1: `Install the following dependencies:`,
            manualStep2: `Copy and paste the following code into your project.`,
            manualStep3: `Update the import paths to match your project setup.`,
        },
        usage: {
            title: `Usage`,
            body: `<ImageEditor> is a controlled, offline component. Decode an image yourself (HTMLImageElement / HTMLCanvasElement / ImageData), hold the edit stack in state, and persist whatever onEditsChange returns. No backend or network calls happen inside the component.`,
        },
        composition: {
            title: `Composition`,
            body: `The component owns the canvas, zoom/pan and the tool sidebar; the consumer owns loading the image, persistence/undo, and what to do with the exported master. Use onExport to receive a finished Blob (rendered client-side) ready to upload.`,
        },
        examples: {
            title: `Examples`,
            default: {
                title: `Photo editor`,
                description: `A real photograph — try the Spot, Censor, Crop and Adjustments tools (double-click any slider to reset it). Use Enlarge above to edit it full-size.`,
            },
        },
        definedBehaviour: {
            title: `Defined behaviour`,
            intro: `Statements describing how <ImageEditor> is expected to behave, each linked to the test that verifies it.`,
            verifiedBy: `verified by`,
            statements: {
                rendersSurface: `Renders the editing surface with the tabbed sidebar shown directly (no FAB).`,
                spotPanel: `Selecting the Spot tab shows the spot-removal panel.`,
                readOnlyHidesTools: `readOnly hides the editing sidebar.`,
                stringsOverride: `Consumer strings override the English defaults.`,
                noEditOnMount: `Mounting does not emit a spurious onEditsChange.`,
            },
        },
        rtl: {
            title: `RTL`,
            body: `The editing canvas is direction-agnostic (image space is fixed); the tool sidebar's text and controls flip under dir="rtl".`,
        },
        apiReference: {
            title: `API Reference`,
            intro: `Props accepted by <ImageEditor>.`,
            props: {
                source: `Required. The image to edit — an HTMLImageElement, HTMLCanvasElement, or ImageData. The consumer decodes/loads it; the component never fetches.`,
                edits: `Required. The non-destructive edit stack (rotation, crop, exposure/contrast/saturation, curves, censor regions, brush strokes, heal spots). Controlled.`,
                onEditsChange: `Required. Fires with the next edit stack after every change; persist it however you like.`,
                readOnly: `Disable all tools and hide the edit FAB — a view-only render of the baked edits.`,
                onExport: `Fires with a finished, client-rendered Blob (and its mime type) when the user exports.`,
                onError: `Fires with a human-readable message when an export/load step fails (replaces app toasts).`,
                exportMime: `MIME type for the exported / downloaded image.`,
                exportQuality: `Encoder quality 0..1 for a lossy exportMime (JPEG/WebP); ignored for PNG.`,
                strings: `Partial override of the editor's English UI strings; omitted keys fall back to the defaults.`,
                storageNamespace: `Prefix for the localStorage keys that persist the brush/spot size + feather, so two consumers don't collide.`,
                className: `Class applied to the editor container.`,
            },
        },
    },
};

export const imageEditorDe: ImageEditorTranslation = {
    default: {
        title: `Fotoeditor`,
        description: `Ein vollständiger, offline arbeitender, nicht-destruktiver Editor: Anpassungen + Tonwertkurven, Ausrichten + Zuschnitt, Zensur (Rechteck / weicher Pinsel) und Lightroom-artige Bereichsreparatur / Heilen. Alles wird clientseitig gerendert und exportiert — Bild rein, Edits + exportierter Blob raus.`,
    },
    doc: {
        installation: {
            title: `Installation`,
            commandTab: `Befehl`,
            manualTab: `Manuell`,
            manualStep1: `Installiere die folgenden Abhängigkeiten:`,
            manualStep2: `Kopiere den folgenden Code in dein Projekt.`,
            manualStep3: `Passe die Importpfade an dein Projekt an.`,
        },
        usage: {
            title: `Verwendung`,
            body: `<ImageEditor> ist eine kontrollierte, offline arbeitende Komponente. Dekodiere das Bild selbst (HTMLImageElement / HTMLCanvasElement / ImageData), halte den Edit-Stack im State und persistiere, was onEditsChange liefert. In der Komponente passieren keine Backend- oder Netzwerkaufrufe.`,
        },
        composition: {
            title: `Komposition`,
            body: `Die Komponente besitzt Canvas, Zoom/Pan und die Werkzeug-Sidebar; der Consumer kümmert sich um das Laden des Bildes, Persistenz/Undo und was mit dem exportierten Master geschieht. Über onExport bekommst du einen fertigen, clientseitig gerenderten Blob zum Hochladen.`,
        },
        examples: {
            title: `Beispiele`,
            default: {
                title: `Fotoeditor`,
                description: `Ein echtes Foto — probiere die Werkzeuge Fleck, Zensur, Zuschnitt und Anpassungen (Doppelklick auf einen Regler setzt ihn zurück). Über „Vergrößern" oben in voller Größe bearbeiten.`,
            },
        },
        definedBehaviour: {
            title: `Festgelegtes Verhalten`,
            intro: `Aussagen darüber, wie sich <ImageEditor> verhalten soll, jeweils mit Verweis auf den Test.`,
            verifiedBy: `geprüft durch`,
            statements: {
                rendersSurface: `Rendert die Bearbeitungsfläche mit direkt angezeigter Tab-Sidebar (kein FAB).`,
                spotPanel: `Auswahl des Fleck-Tabs zeigt das Bereichsreparatur-Panel.`,
                readOnlyHidesTools: `readOnly versteckt die Bearbeitungs-Sidebar.`,
                stringsOverride: `Consumer-Strings überschreiben die englischen Defaults.`,
                noEditOnMount: `Das Mounten löst kein unbeabsichtigtes onEditsChange aus.`,
            },
        },
        rtl: {
            title: `RTL`,
            body: `Die Bearbeitungsfläche ist richtungsneutral (Bildkoordinaten sind fix); Text und Controls der Werkzeug-Sidebar drehen sich unter dir="rtl".`,
        },
        apiReference: {
            title: `API-Referenz`,
            intro: `Props, die <ImageEditor> akzeptiert.`,
            props: {
                source: `Pflicht. Das zu bearbeitende Bild — ein HTMLImageElement, HTMLCanvasElement oder ImageData. Der Consumer lädt es; die Komponente lädt nie selbst.`,
                edits: `Pflicht. Der nicht-destruktive Edit-Stack (Drehung, Zuschnitt, Belichtung/Kontrast/Sättigung, Kurven, Zensurbereiche, Pinselstriche, Heilstellen). Kontrolliert.`,
                onEditsChange: `Pflicht. Wird nach jeder Änderung mit dem neuen Edit-Stack aufgerufen; persistiere ihn beliebig.`,
                readOnly: `Deaktiviert alle Werkzeuge und versteckt den FAB — eine reine Ansicht der eingebackenen Edits.`,
                onExport: `Wird mit einem fertigen, clientseitig gerenderten Blob (und dessen MIME-Typ) beim Export aufgerufen.`,
                onError: `Wird mit einer lesbaren Meldung aufgerufen, wenn ein Export-/Ladeschritt fehlschlägt (ersetzt App-Toasts).`,
                exportMime: `MIME-Typ für das exportierte / heruntergeladene Bild.`,
                exportQuality: `Encoder-Qualität 0..1 für einen verlustbehafteten exportMime (JPEG/WebP); bei PNG ignoriert.`,
                strings: `Teilweise Überschreibung der englischen UI-Strings; ausgelassene Schlüssel fallen auf die Defaults zurück.`,
                storageNamespace: `Präfix für die localStorage-Schlüssel, die Pinsel-/Fleckgröße + Weichzeichnung speichern, damit zwei Consumer nicht kollidieren.`,
                className: `Klasse für den Editor-Container.`,
            },
        },
    },
};
