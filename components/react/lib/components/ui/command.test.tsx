import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Command, CommandDialog, CommandInput } from "./command";

// cmdk wires the CommandInput's `aria-labelledby` to a visually-hidden
// `<label>` whose text comes from the Command `label` prop. Without a label
// that element is empty and the role="combobox" input has no accessible name
// (a placeholder is not one — it drops out of the a11y tree once the user
// types). The Command wrapper therefore defaults a translated `label`.
// Rendered without a `MowsProvider` here, so the context-free English fallback
// ("Search") applies.
describe(`Command accessible name`, () => {
    it(`gives the input an accessible name by default (no label prop supplied)`, () => {
        render(
            <Command>
                <CommandInput />
            </Command>
        );
        expect(screen.getByRole(`combobox`)).toHaveAccessibleName(`Search`);
    });

    it(`still names the input when only a placeholder is provided`, () => {
        render(
            <Command>
                <CommandInput placeholder={`Find a command`} />
            </Command>
        );
        const input = screen.getByRole(`combobox`);
        expect(input).toHaveAttribute(`placeholder`, `Find a command`);
        expect(input).toHaveAccessibleName(`Search`);
    });

    it(`lets an explicit label win over the default`, () => {
        render(
            <Command label={`Search timezones`}>
                <CommandInput />
            </Command>
        );
        expect(screen.getByRole(`combobox`)).toHaveAccessibleName(`Search timezones`);
    });
});

// The CommandDialog wraps its content in a Radix dialog, which needs an
// accessible name even though the visual title is hidden. It reads the title
// from the lib translation; rendered provider-free here, so the English
// fallback ("Command Menu") applies.
describe(`CommandDialog accessible name`, () => {
    it(`gives the dialog a visually-hidden translated title`, () => {
        render(
            <CommandDialog open>
                <div>content</div>
            </CommandDialog>
        );
        expect(screen.getByRole(`dialog`)).toHaveAccessibleName(`Command Menu`);
    });
});
