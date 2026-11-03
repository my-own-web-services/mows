import { useState } from "react";
import DatePicker from "../../../lib/components/dateTime/datePicker/DatePicker";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

const Example = () => {
    const [value, setValue] = useState<Date | undefined>(new Date());
    useExampleState({ value: value?.toISOString().slice(0, 10) ?? null });

    return (
        <div className={`max-w-md`}>
            <DatePicker value={value} onChange={setValue} />
        </div>
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.datePicker.default,
    Example
};

export default module;
