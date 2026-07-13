/**
 * Translation slice for sliderField.
 *
 * Owns the type and both locale literals for this feature in one
 * place. Edits to sliderField's strings happen here; the top-level
 * Translation interface and locale files just reference these exports.
 */

export interface SliderFieldTranslation {
  default: { title: string; description: string };
  scrub: { title: string; description: string };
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
      scrub: { title: string; description: string };
    };
    definedBehaviour: {
      title: string;
      intro: string;
      verifiedBy: string;
      statements: {
        rendersLabelValue: string;
        scrubsOnDrag: string;
        clickEditsCommits: string;
        doubleClickResets: string;
        clampsTypedValue: string;
      };
    };
    rtl: { title: string; body: string };
    apiReference: { title: string; intro: string };
  };
}

export const sliderFieldEn: SliderFieldTranslation = {
  default: {
    title: `Default`,
    description: `A labelled slider with a formatted, click-to-edit value on the right.`,
  },
  scrub: {
    title: `Scrub & reset`,
    description: `Drag the value left/right to scrub it, click to type an exact value, and double-click to reset.`,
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
      body: `<SliderField> is a controlled slider with a Lightroom/Photoshop-style value field: the label sits above a full-width slider, and the value on the right is both editable and scrubbable.`,
    },
    composition: {
      title: `Composition`,
      body: `Used standalone for numeric controls, and as the building block for every tone / spot / angle slider inside <ImageEditor>.`,
    },
    examples: {
      title: `Examples`,
      default: { title: `Default`, description: `A labelled slider with a formatted value.` },
      scrub: { title: `Scrub & reset`, description: `Scrubbable, editable, and double-click resettable.` },
    },
    definedBehaviour: {
      title: `Defined behaviour`,
      intro: `Statements describing how <SliderField> is expected to behave, each linked to the test that verifies it.`,
      verifiedBy: `verified by`,
      statements: {
        rendersLabelValue: `Renders the label and the formatted value.`,
        scrubsOnDrag: `Scrubs the value when dragging horizontally over the value field.`,
        clickEditsCommits: `Enters edit mode on a click and commits a typed value on Enter.`,
        doubleClickResets: `Double-clicking the value resets to resetValue.`,
        clampsTypedValue: `Clamps and quantizes a typed value that is out of range.`,
      },
    },
    rtl: {
      title: `RTL`,
      body: `Under dir="rtl" the label / value row and the slider mirror; the value field stays right-aligned within its box.`,
    },
    apiReference: {
      title: `API Reference`,
      intro: `Props accepted by <SliderField>.`,
    },
  },
};

export const sliderFieldDe: SliderFieldTranslation = {
  default: {
    title: `Standard`,
    description: `Ein beschrifteter Slider mit einem formatierten, klick-editierbaren Wert rechts.`,
  },
  scrub: {
    title: `Scrubben & Zurücksetzen`,
    description: `Ziehe den Wert nach links/rechts zum Scrubben, klicke zum Eintippen, doppelklicke zum Zurücksetzen.`,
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
      body: `<SliderField> ist ein kontrollierter Slider mit einem Lightroom/Photoshop-artigen Wertfeld: das Label sitzt über einem vollbreiten Slider, und der Wert rechts ist sowohl editierbar als auch scrubbar.`,
    },
    composition: {
      title: `Komposition`,
      body: `Standalone für numerische Steuerungen und als Baustein für jeden Ton-/Spot-/Winkel-Slider innerhalb <ImageEditor>.`,
    },
    examples: {
      title: `Beispiele`,
      default: { title: `Standard`, description: `Ein beschrifteter Slider mit formatiertem Wert.` },
      scrub: { title: `Scrubben & Zurücksetzen`, description: `Scrubbar, editierbar und per Doppelklick zurücksetzbar.` },
    },
    definedBehaviour: {
      title: `Festgelegtes Verhalten`,
      intro: `Aussagen darüber, wie sich <SliderField> verhalten soll, jeweils mit Verweis auf den Test.`,
      verifiedBy: `geprüft durch`,
      statements: {
        rendersLabelValue: `Rendert das Label und den formatierten Wert.`,
        scrubsOnDrag: `Scrubbt den Wert beim horizontalen Ziehen über das Wertfeld.`,
        clickEditsCommits: `Wechselt beim Klick in den Bearbeitungsmodus und übernimmt einen eingetippten Wert mit Enter.`,
        doubleClickResets: `Ein Doppelklick auf den Wert setzt auf resetValue zurück.`,
        clampsTypedValue: `Begrenzt und quantisiert einen eingetippten Wert außerhalb des Bereichs.`,
      },
    },
    rtl: {
      title: `RTL`,
      body: `Unter dir="rtl" spiegeln sich Label-/Wert-Zeile und Slider; das Wertfeld bleibt rechtsbündig in seiner Box.`,
    },
    apiReference: {
      title: `API-Referenz`,
      intro: `Props, die <SliderField> akzeptiert.`,
    },
  },
};
