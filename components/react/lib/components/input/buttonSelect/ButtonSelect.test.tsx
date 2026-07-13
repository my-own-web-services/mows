import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ButtonSelect, { type ButtonSelectOption } from "./ButtonSelect";

// Mock icons for testing
const TestIcon1 = () => <span data-testid={`icon-1`}>📁</span>;
const TestIcon2 = () => <span data-testid={`icon-2`}>📄</span>;
const TestIcon3 = () => <span data-testid={`icon-3`}>⚙️</span>;

const mockOptions: ButtonSelectOption[] = [
    { id: `folder`, icon: <TestIcon1 />, label: `Folder View` },
    { id: `file`, icon: <TestIcon2 />, label: `File View` },
    { id: `settings`, icon: <TestIcon3 />, label: `Settings`, disabled: true }
];

describe(`ButtonSelect`, () => {
    it(`renders all options`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        expect(screen.getByTestId(`icon-1`)).toBeInTheDocument();
        expect(screen.getByTestId(`icon-2`)).toBeInTheDocument();
        expect(screen.getByTestId(`icon-3`)).toBeInTheDocument();
    });

    it(`shows selected option with default variant`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        const selectedButton = screen.getByTitle(`Folder View`);
        expect(selectedButton).toHaveAttribute(`aria-pressed`, `true`);
    });

    it(`shows non-selected options with outline variant`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        const nonSelectedButton = screen.getByTitle(`File View`);
        expect(nonSelectedButton).toHaveAttribute(`aria-pressed`, `false`);
    });

    it(`calls onSelectionChange when option is clicked`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        const fileButton = screen.getByTitle(`File View`);
        fireEvent.click(fileButton);

        expect(onSelectionChange).toHaveBeenCalledWith(`file`);
    });

    it(`does not call onSelectionChange when disabled option is clicked`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        const settingsButton = screen.getByTitle(`Settings`);
        fireEvent.click(settingsButton);

        expect(onSelectionChange).not.toHaveBeenCalled();
    });

    it(`does not call onSelectionChange when component is disabled`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
                disabled
            />
        );

        const fileButton = screen.getByTitle(`File View`);
        fireEvent.click(fileButton);

        expect(onSelectionChange).not.toHaveBeenCalled();
    });

    it(`applies custom className`, () => {
        const onSelectionChange = vi.fn();
        const { container } = render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
                className={`custom-class`}
            />
        );

        const buttonGroup = container.querySelector(`.ButtonSelect`);
        expect(buttonGroup).toHaveClass(`custom-class`);
    });

    it(`applies custom styles`, () => {
        const onSelectionChange = vi.fn();
        const customStyle = { backgroundColor: `red` };
        const { container } = render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
                style={customStyle}
            />
        );

        const buttonGroup = container.querySelector(`.ButtonSelect`);
        expect(buttonGroup).toHaveStyle(`background-color: rgb(255, 0, 0)`);
    });

    it(`has proper accessibility attributes`, () => {
        const onSelectionChange = vi.fn();
        const { container } = render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        const buttonGroup = container.querySelector(`.ButtonSelect`);
        expect(buttonGroup).toHaveAttribute(`role`, `group`);
        expect(buttonGroup).toHaveAttribute(`aria-label`, `Button group`);
    });

    it(`marks the selected option with the primary highlight, not the accent hover style`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        const selectedButton = screen.getByTitle(`Folder View`);
        // Selected uses the primary token so it stays distinct from the
        // accent-coloured hover of a merely hovered, unselected option.
        expect(selectedButton).toHaveClass(`bg-primary`);
        expect(selectedButton).not.toHaveClass(`bg-accent`);

        const nonSelectedButton = screen.getByTitle(`File View`);
        expect(nonSelectedButton).not.toHaveClass(`bg-primary`);
    });

    it(`exposes each option label as the button accessible name`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
            />
        );

        // The icon-only buttons get their accessible name from label via
        // aria-label, so they are reachable by role + name.
        expect(screen.getByRole(`button`, { name: `Folder View` })).toBeInTheDocument();
        expect(screen.getByRole(`button`, { name: `File View` })).toBeInTheDocument();
    });

    it(`uses the ariaLabel prop as the group accessible name`, () => {
        const onSelectionChange = vi.fn();
        const { container } = render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
                ariaLabel={`View mode`}
            />
        );

        const buttonGroup = container.querySelector(`.ButtonSelect`);
        expect(buttonGroup).toHaveAttribute(`aria-label`, `View mode`);
    });

    it(`forwards data-testid and id onto the group wrapper`, () => {
        const onSelectionChange = vi.fn();
        render(
            <ButtonSelect
                options={mockOptions}
                selectedId={`folder`}
                onSelectionChange={onSelectionChange}
                data-testid={`view-switch`}
                id={`view-switch-id`}
            />
        );

        const buttonGroup = screen.getByTestId(`view-switch`);
        expect(buttonGroup).toHaveClass(`ButtonSelect`);
        expect(buttonGroup).toHaveAttribute(`id`, `view-switch-id`);
    });
});
