/**
 * Translation slice for errorBoundary.
 *
 * Owns the type and both locale literals for this feature in one
 * place. Edits to errorBoundary's strings happen here; the top-level
 * Translation interface and locale files just reference these exports.
 */

export interface ErrorBoundaryTranslation {
  default: { title: string; description: string };
  customFallback: { title: string; description: string };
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
      customFallback: { title: string; description: string };
    };
    definedBehaviour: {
      title: string;
      intro: string;
      verifiedBy: string;
      statements: {
        rendersChildren: string;
        defaultFallbackToast: string;
        customFallback: string;
        callsOnError: string;
        recoversOnRetry: string;
      };
    };
    rtl: { title: string; body: string };
    apiReference: { title: string; intro: string };
  };
}

export const errorBoundaryEn: ErrorBoundaryTranslation = {
  default: {
    title: `Default fallback`,
    description: `When a child throws during render, the boundary shows a minimal accessible fallback and fires a toast.`,
  },
  customFallback: {
    title: `Custom fallback`,
    description: `Pass fallback to render your own UI, and onError to forward the error to your telemetry.`,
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
      body: `<ErrorBoundary> catches render-time errors thrown anywhere in its child subtree, surfaces the message in a toast, and renders a fallback instead of unmounting the whole React tree. Prefer several focused boundaries over one top-level one.`,
    },
    composition: {
      title: `Composition`,
      body: `Wrap any risky subtree — data-driven panels, third-party widgets, lazily-loaded sections, or route roots. A boundary only catches errors from components below it.`,
    },
    examples: {
      title: `Examples`,
      default: { title: `Default fallback`, description: `The built-in "Something went wrong" fallback.` },
      customFallback: { title: `Custom fallback`, description: `Your own fallback UI plus an onError hook.` },
    },
    definedBehaviour: {
      title: `Defined behaviour`,
      intro: `Statements describing how <ErrorBoundary> is expected to behave, each linked to the test that verifies it.`,
      verifiedBy: `verified by`,
      statements: {
        rendersChildren: `Renders children when nothing throws.`,
        defaultFallbackToast: `Renders the default fallback and fires a toast when a child throws.`,
        customFallback: `Renders a custom fallback when one is provided.`,
        callsOnError: `Calls onError with the error and the component stack.`,
        recoversOnRetry: `Recovers via "Try again" once the child stops throwing.`,
      },
    },
    rtl: {
      title: `RTL`,
      body: `The fallback is centred text and direction-agnostic; under dir="rtl" it mirrors with the surrounding layout.`,
    },
    apiReference: {
      title: `API Reference`,
      intro: `Props accepted by <ErrorBoundary>.`,
    },
  },
};

export const errorBoundaryDe: ErrorBoundaryTranslation = {
  default: {
    title: `Standard-Fallback`,
    description: `Wenn ein Kind beim Rendern wirft, zeigt die Boundary einen minimalen barrierefreien Fallback und feuert einen Toast.`,
  },
  customFallback: {
    title: `Eigener Fallback`,
    description: `Übergib fallback für eigene UI und onError, um den Fehler an deine Telemetrie weiterzugeben.`,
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
      body: `<ErrorBoundary> fängt Render-Fehler aus dem Kind-Teilbaum ab, zeigt die Meldung als Toast und rendert einen Fallback, statt den gesamten React-Baum abzuhängen. Bevorzuge mehrere fokussierte Boundaries statt einer einzigen auf oberster Ebene.`,
    },
    composition: {
      title: `Komposition`,
      body: `Umschließe jeden riskanten Teilbaum — datengetriebene Panels, Fremd-Widgets, lazy geladene Bereiche oder Route-Roots. Eine Boundary fängt nur Fehler aus darunterliegenden Komponenten.`,
    },
    examples: {
      title: `Beispiele`,
      default: { title: `Standard-Fallback`, description: `Der eingebaute „Etwas ist schiefgelaufen"-Fallback.` },
      customFallback: { title: `Eigener Fallback`, description: `Eigene Fallback-UI plus onError-Hook.` },
    },
    definedBehaviour: {
      title: `Festgelegtes Verhalten`,
      intro: `Aussagen darüber, wie sich <ErrorBoundary> verhalten soll, jeweils mit Verweis auf den Test.`,
      verifiedBy: `geprüft durch`,
      statements: {
        rendersChildren: `Rendert die Kinder, wenn nichts wirft.`,
        defaultFallbackToast: `Rendert den Standard-Fallback und feuert einen Toast, wenn ein Kind wirft.`,
        customFallback: `Rendert einen eigenen Fallback, wenn einer angegeben ist.`,
        callsOnError: `Ruft onError mit dem Fehler und dem Component-Stack auf.`,
        recoversOnRetry: `Erholt sich über „Try again", sobald das Kind nicht mehr wirft.`,
      },
    },
    rtl: {
      title: `RTL`,
      body: `Der Fallback ist zentrierter Text und richtungsagnostisch; unter dir="rtl" spiegelt er mit dem umgebenden Layout.`,
    },
    apiReference: {
      title: `API-Referenz`,
      intro: `Props, die <ErrorBoundary> akzeptiert.`,
    },
  },
};
