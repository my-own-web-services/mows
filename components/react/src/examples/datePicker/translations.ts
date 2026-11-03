/**
 * Translation slice for datePicker (the date-only picker).
 *
 * Owns the type and both locale literals for this feature in one place, mirroring
 * the dateTimePicker slice. The top-level Translation interface and the locale
 * files just reference these exports.
 */

export interface DatePickerTranslation {
  default: { title: string; description: string };
  clearable: { title: string; description: string };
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
      clearable: { title: string; description: string };
    };
    definedBehaviour: {
      title: string;
      intro: string;
      verifiedBy: string;
      statements: {
        rendersTextInput: string;
        seedsFromDefault: string;
        reflectsControlled: string;
        firesOnConfirm: string;
        disabledForwards: string;
        dateOnly: string;
        clearsWhenClearable: string;
      };
    };
    rtl: { title: string; body: string };
    apiReference: { title: string; intro: string };
  };
}

export const datePickerEn: DatePickerTranslation = {
  default: {
    title: `Default`,
    description: `A text input + popover calendar for a single calendar day (no time).`,
  },
  clearable: {
    title: `Clearable (optional field)`,
    description: `Set clearable to show an inline clear button and let an emptied field commit as "no date".`,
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
      body: `<DatePicker> wires a text input to a popover calendar for a single calendar day. Values are always local midnight — there is no time-of-day. Pass value + onChange for controlled use, or defaultValue for uncontrolled.`,
    },
    composition: {
      title: `Composition`,
      body: `Set clearable for optional fields (empty = no date, plus an inline clear button); disableFuture to prevent picking dates after today.`,
    },
    examples: {
      title: `Examples`,
      default: {
        title: `Default`,
        description: `Text input + calendar, date only.`,
      },
      clearable: {
        title: `Clearable`,
        description: `Optional field with a clear button.`,
      },
    },
    definedBehaviour: {
      title: `Defined behaviour`,
      intro: `Statements describing how <DatePicker> is expected to behave, each linked to the test that verifies it.`,
      verifiedBy: `verified by`,
      statements: {
        rendersTextInput: `Renders a date text input.`,
        seedsFromDefault: `Uses defaultValue to seed the displayed value.`,
        reflectsControlled: `Reflects a controlled value prop.`,
        firesOnConfirm: `Fires onChange with a midnight date when the text input is confirmed.`,
        disabledForwards: `Renders disabled when disabled is set.`,
        dateOnly: `Shows no time part in the display.`,
        clearsWhenClearable: `Shows a clear button and clears the value when clearable.`,
      },
    },
    rtl: {
      title: `RTL`,
      body: `Under dir="rtl" the calendar header mirrors direction.`,
    },
    apiReference: {
      title: `API Reference`,
      intro: `Props accepted by <DatePicker>.`,
    },
  },
};

export const datePickerDe: DatePickerTranslation = {
  default: {
    title: `Standard`,
    description: `Ein Textfeld + Popover-Kalender für einen einzelnen Kalendertag (ohne Uhrzeit).`,
  },
  clearable: {
    title: `Löschbar (optionales Feld)`,
    description: `clearable zeigt einen Lösch-Button und lässt ein geleertes Feld als „kein Datum" bestätigen.`,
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
      body: `<DatePicker> verdrahtet ein Textfeld mit einem Popover-Kalender für einen einzelnen Kalendertag. Werte liegen immer auf lokaler Mitternacht — es gibt keine Uhrzeit. value + onChange für kontrolliert, defaultValue für unkontrolliert.`,
    },
    composition: {
      title: `Komposition`,
      body: `clearable für optionale Felder (leer = kein Datum, plus Lösch-Button); disableFuture, um Daten nach heute zu blocken.`,
    },
    examples: {
      title: `Beispiele`,
      default: {
        title: `Standard`,
        description: `Textfeld + Kalender, nur Datum.`,
      },
      clearable: {
        title: `Löschbar`,
        description: `Optionales Feld mit Lösch-Button.`,
      },
    },
    definedBehaviour: {
      title: `Festgelegtes Verhalten`,
      intro: `Aussagen darüber, wie sich <DatePicker> verhalten soll, jeweils mit Verweis auf den Test.`,
      verifiedBy: `geprüft durch`,
      statements: {
        rendersTextInput: `Rendert ein Datums-Textfeld.`,
        seedsFromDefault: `Übernimmt defaultValue als Startwert.`,
        reflectsControlled: `Spiegelt ein kontrolliertes value-Prop.`,
        firesOnConfirm: `Feuert onChange mit einem Mitternachts-Datum beim Bestätigen des Textfelds.`,
        disabledForwards: `Rendert disabled, wenn disabled gesetzt ist.`,
        dateOnly: `Zeigt keinen Zeitanteil in der Anzeige.`,
        clearsWhenClearable: `Zeigt einen Lösch-Button und leert den Wert, wenn clearable gesetzt ist.`,
      },
    },
    rtl: {
      title: `RTL`,
      body: `Unter dir="rtl" spiegelt der Kalender-Header.`,
    },
    apiReference: {
      title: `API-Referenz`,
      intro: `Props, die <DatePicker> akzeptiert.`,
    },
  },
};
