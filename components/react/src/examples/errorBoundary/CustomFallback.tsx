import ErrorBoundary from "../../../lib/components/utils/errorBoundary/ErrorBoundary";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

const Boom = (): null => {
    throw new Error(`Widget crashed`);
};

// Pass `fallback` to render your own UI in place of the failed subtree, and
// `onError` to forward the error to your telemetry pipeline (a toast still
// fires automatically through the library's shared sonner channel).
const Example = () => {
    useExampleState({ standalone: false });

    return (
        <div className={`max-w-sm`}>
            <ErrorBoundary
                fallback={
                    <div className={`rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive`}>
                        This widget is temporarily unavailable.
                    </div>
                }
                onError={(error) => {
                    // Forward to your own reporting pipeline here.
                    void error;
                }}
            >
                <Boom />
            </ErrorBoundary>
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.errorBoundary.customFallback,
    Example
};

export default module;
