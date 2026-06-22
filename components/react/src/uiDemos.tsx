import { type ReactNode } from "react";
import StepsDocPage from "./examples/steps/StepsDocPage";
import TabsDocPage from "./examples/tabs/TabsDocPage";
import SidebarDocPage from "./examples/sidebar/SidebarDocPage";
import BadgeDocPage from "./examples/badge/BadgeDocPage";
import ButtonDocPage from "./examples/button/ButtonDocPage";
import CardDocPage from "./examples/card/CardDocPage";
import CheckboxDocPage from "./examples/checkbox/CheckboxDocPage";
import SwitchDocPage from "./examples/switch/SwitchDocPage";
import InputDocPage from "./examples/input/InputDocPage";
import LabelDocPage from "./examples/label/LabelDocPage";
import TextareaDocPage from "./examples/textarea/TextareaDocPage";
import SkeletonDocPage from "./examples/skeleton/SkeletonDocPage";
import ProgressDocPage from "./examples/progress/ProgressDocPage";
import DialogDocPage from "./examples/dialog/DialogDocPage";
import PopoverDocPage from "./examples/popover/PopoverDocPage";
import ScrollAreaDocPage from "./examples/scrollArea/ScrollAreaDocPage";
import RadioGroupDocPage from "./examples/radioGroup/RadioGroupDocPage";
import SliderDocPage from "./examples/slider/SliderDocPage";
import ContextMenuDocPage from "./examples/contextMenu/ContextMenuDocPage";
import DropdownMenuDocPage from "./examples/dropdownMenu/DropdownMenuDocPage";
import HoverCardDocPage from "./examples/hoverCard/HoverCardDocPage";
import SelectDocPage from "./examples/select/SelectDocPage";
import SonnerDocPage from "./examples/sonner/SonnerDocPage";
import InputGroupDocPage from "./examples/inputGroup/InputGroupDocPage";
import ResizableDocPage from "./examples/resizable/ResizableDocPage";
import CalendarDocPage from "./examples/calendar/CalendarDocPage";
import ChartDocPage from "./examples/chart/ChartDocPage";
import CollapsibleDocPage from "./examples/collapsible/CollapsibleDocPage";

// ARCH-18/19: previous declarations (`useUi`, `Frame`, `Row`, `UiT`) were
// dead after the DocPage migration. They held the entire `example.ui`
// translation block alive via TypeScript — removing them lets a future
// pass delete that orphaned block too.

// ARCH-20: the `<DemoFrame>` / `useTranslations` / `ExampleT|DemosT|CommonT`
// scaffolding lived in `demos.tsx` for the same reason and is similarly
// safe to retire once it no longer has callers.

// Steps now ships a full shadcn-style documentation page: narrative
// sections (Installation / Usage / Composition), a stack of examples
// (Line / Vertical / Disabled / Icons), a Defined Behaviour table that
// pins statements to verified tests, an RTL showcase, and an API
// reference. The on-this-page rail is the nested <PageIndex>.
const StepsDemo = () => <StepsDocPage />;

export interface UiDemoEntry {
    readonly id: string;
    readonly name: string;
    readonly render: () => ReactNode;
    readonly searchTags?: readonly string[];
}

export const uiDemos: UiDemoEntry[] = [
    { id: `button`, name: `Button`, render: () => <ButtonDocPage /> },
    { id: `badge`, name: `Badge`, render: () => <BadgeDocPage /> },
    { id: `card`, name: `Card`, render: () => <CardDocPage /> },
    { id: `input`, name: `Input`, render: () => <InputDocPage /> },
    { id: `textarea`, name: `Textarea`, render: () => <TextareaDocPage /> },
    { id: `label`, name: `Label`, render: () => <LabelDocPage /> },
    { id: `checkbox`, name: `Checkbox`, render: () => <CheckboxDocPage /> },
    { id: `switch`, name: `Switch`, render: () => <SwitchDocPage /> },
    { id: `select`, name: `Select`, render: () => <SelectDocPage /> },
    { id: `radioGroup`, name: `RadioGroup`, render: () => <RadioGroupDocPage /> },
    { id: `slider`, name: `Slider`, render: () => <SliderDocPage />, searchTags: [`range`, `track`, `thumb`] },
    { id: `progress`, name: `Progress`, render: () => <ProgressDocPage /> },
    { id: `tabs`, name: `Tabs`, render: () => <TabsDocPage /> },
    { id: `sidebar`, name: `Sidebar`, render: () => <SidebarDocPage /> },
    { id: `dialog`, name: `Dialog`, render: () => <DialogDocPage /> },
    { id: `popover`, name: `Popover`, render: () => <PopoverDocPage /> },
    { id: `hoverCard`, name: `HoverCard`, render: () => <HoverCardDocPage /> },
    { id: `dropdownMenu`, name: `DropdownMenu`, render: () => <DropdownMenuDocPage /> },
    { id: `contextMenu`, name: `ContextMenu`, render: () => <ContextMenuDocPage /> },
    { id: `skeleton`, name: `Skeleton`, render: () => <SkeletonDocPage /> },
    { id: `scrollArea`, name: `ScrollArea`, render: () => <ScrollAreaDocPage /> },
    { id: `resizable`, name: `Resizable`, render: () => <ResizableDocPage /> },
    { id: `sonner`, name: `Sonner`, render: () => <SonnerDocPage /> },
    { id: `inputGroup`, name: `InputGroup`, render: () => <InputGroupDocPage /> },
    { id: `calendar`, name: `Calendar`, render: () => <CalendarDocPage /> },
    { id: `chart`, name: `Chart`, render: () => <ChartDocPage />, searchTags: [`recharts`, `bar`, `line`, `area`, `pie`, `radar`, `radial`, `graph`, `diagram`, `data viz`, `visualization`] },
    { id: `collapsible`, name: `Collapsible`, render: () => <CollapsibleDocPage />, searchTags: [`accordion`, `disclosure`, `expand`] },
    { id: `steps`, name: `Steps`, render: () => <StepsDemo /> }
];
