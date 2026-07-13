import { useState } from "react";
import { SliderField } from "../../../lib/components/input/sliderField/SliderField";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

const Example = () => {
    const [value, setValue] = useState(0.3);
    useExampleState({ value });

    return (
        <div className={`max-w-xs`}>
            <SliderField
                label={`Exposure`}
                value={value}
                onChange={setValue}
                min={-1}
                max={1}
                step={0.01}
                resetValue={0}
                format={(v) => (v > 0 ? `+` : ``) + v.toFixed(2)}
            />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.sliderField.default,
    Example
};

export default module;
