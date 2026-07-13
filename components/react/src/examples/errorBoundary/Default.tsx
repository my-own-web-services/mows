import ErrorBoundary from "../../../lib/components/utils/errorBoundary/ErrorBoundary";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

// A child that throws during render. Throwing during render is exactly what a
// React error boundary is designed to catch, so the boundary below renders its
// default fallback ("Something went wrong" + a "Try again" button) instead of
// letting the whole tree unmount.
const Boom = (): null => {
    throw new Error(`This panel failed to render`);
};

const Example = () => {
    useExampleState({ standalone: false });

    return (
        <div className={`max-w-sm`}>
            <ErrorBoundary>
                <Boom />
            </ErrorBoundary>
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.errorBoundary.default,
    Example
};

export default module;
