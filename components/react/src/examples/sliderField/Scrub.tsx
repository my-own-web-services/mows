import { useState } from "react";
import { SliderField } from "../../../lib/components/input/sliderField/SliderField";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

// The value on the right is both editable (click to type) and scrubbable
// (drag left/right, Photoshop "scrubby slider"). Double-clicking the slider
// or the value resets to `resetValue`.
const Example = () => {
    const [value, setValue] = useState(50);
    useExampleState({ value });

    return (
        <div className={`max-w-xs`}>
            <SliderField
                label={`Quality`}
                value={value}
                onChange={setValue}
                min={0}
                max={100}
                step={1}
                scrubStep={1}
                resetValue={50}
                format={(v) => `${v}%`}
            />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.sliderField.scrub,
    Example
};

export default module;
