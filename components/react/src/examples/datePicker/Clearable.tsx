import { useState } from "react";
import DatePicker from "../../../lib/components/dateTime/datePicker/DatePicker";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

const Example = () => {
    const [value, setValue] = useState<Date | undefined>(undefined);
    useExampleState({ value: value?.toISOString().slice(0, 10) ?? null });

    return (
        <div className={`max-w-md`}>
            <DatePicker value={value} onChange={setValue} clearable />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.datePicker.clearable,
    Example
};

export default module;
