import { LayoutGrid, List, Table } from "lucide-react";
import { useState } from "react";
import ButtonSelect from "../../../lib/components/input/buttonSelect/ButtonSelect";
import { useExampleState } from "../harness/useExampleState";
import type { ExampleModule } from "../harness/types";

const Example = () => {
    const [selected, setSelected] = useState(`grid`);
    useExampleState({ selected, disabled: true });

    return (
        <ButtonSelect
            disabled
            selectedId={selected}
            onSelectionChange={setSelected}
            options={[
                { id: `grid`, icon: <LayoutGrid />, label: `Grid` },
                { id: `list`, icon: <List />, label: `List` },
                { id: `table`, icon: <Table />, label: `Table` }
            ]}
        />
    );
};

const module: ExampleModule = {
    strings: (t) => t.examples.buttonSelect.disabled,
    Example
};

export default module;
