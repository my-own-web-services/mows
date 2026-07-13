import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import InlineEdit from "./InlineEdit";

const Controlled = ({ initial = `alpha`, onCommit }: { initial?: string; onCommit?: (s: string) => void }) => {
    const [value, setValue] = useState(initial);
    const handle = (s: string) => {
        onCommit?.(s);
        setValue(s);
    };
    return <InlineEdit value={value} onCommit={handle} ariaLabel={`field`} />;
};

it(`renders the current value in display mode`, () => {
    render(<Controlled initial={`alpha`} />);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    expect(editor).toHaveTextContent(`alpha`);
    // Not focused / not editing → ring class should not be present.
    expect(editor.className).not.toContain(`ring-2`);
});

it(`commits on Enter with the trimmed value`, () => {
    const onCommit = vi.fn();
    render(<Controlled initial={`alpha`} onCommit={onCommit} />);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    act(() => {
        editor.focus();
    });
    // Replace content via the contentEditable DOM API; the component reads
    // textContent on commit.
    editor.textContent = `  bravo  `;
    fireEvent.keyDown(editor, { key: `Enter` });
    act(() => {
        editor.blur();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(`bravo`);
});

it(`cancels on Escape without firing onCommit`, () => {
    const onCommit = vi.fn();
    render(<Controlled initial={`alpha`} onCommit={onCommit} />);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    act(() => {
        editor.focus();
    });
    editor.textContent = `bravo`;
    fireEvent.keyDown(editor, { key: `Escape` });
    expect(onCommit).not.toHaveBeenCalled();
    // The component restores the previous value on cancel.
    expect(editor.textContent).toBe(`alpha`);
});

it(`discards empty or unchanged values`, () => {
    const onCommit = vi.fn();
    render(<Controlled initial={`alpha`} onCommit={onCommit} />);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    act(() => {
        editor.focus();
    });
    // Unchanged value
    fireEvent.keyDown(editor, { key: `Enter` });
    act(() => {
        editor.blur();
    });
    // Empty value
    act(() => {
        editor.focus();
    });
    editor.textContent = `   `;
    fireEvent.keyDown(editor, { key: `Enter` });
    act(() => {
        editor.blur();
    });
    expect(onCommit).not.toHaveBeenCalled();
});

it(`does not render edit / save / cancel buttons when disabled`, () => {
    render(
        <InlineEdit value={`read-only`} onCommit={() => {}} disabled ariaLabel={`field`} />
    );
    expect(screen.queryByRole(`button`, { name: `Edit` })).toBeNull();
    expect(screen.queryByRole(`button`, { name: `Save` })).toBeNull();
    expect(screen.queryByRole(`button`, { name: `Cancel` })).toBeNull();
});

it(`keeps the affordance column at a fixed width across states`, () => {
    const { container } = render(<Controlled initial={`alpha`} />);
    // The affordance column is the second child of the outer wrapper and
    // must carry the fixed-width token regardless of edit state.
    const outer = container.firstChild as HTMLElement;
    const affordance = outer.querySelector(`.grid.grid-cols-2`) as HTMLElement;
    expect(affordance).toBeTruthy();
    expect(affordance.className).toContain(`w-12`);
    // Switching to editing must not remove or alter that class.
    const editor = screen.getByRole(`textbox`, { name: `field` });
    act(() => {
        editor.focus();
    });
    expect(affordance.className).toContain(`w-12`);
});

it(`activates the pencil affordance on click (keyboard-equivalent path)`, () => {
    // The pencil fires on onClick — the same event a focused button emits for
    // Enter / Space — so a keyboard user can open the editor, not just a
    // mouse user. Before the fix the pencil only reacted to onMouseDown.
    render(<Controlled initial={`alpha`} />);
    const pencil = screen.getByRole(`button`, { name: `Edit` });
    act(() => {
        pencil.focus();
    });
    fireEvent.click(pencil);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    // Entering edit mode adds the focus ring class.
    expect(editor.className).toContain(`ring-2`);
});

it(`reveals the pencil when it receives keyboard focus`, () => {
    render(<Controlled initial={`alpha`} />);
    const pencil = screen.getByRole(`button`, { name: `Edit` });
    // Without focus-visible:opacity-100 a keyboard user tabs onto a fully
    // invisible control.
    expect(pencil.className).toContain(`focus-visible:opacity-100`);
});

it(`width prop locks the editor element to a fixed pixel width`, () => {
    render(
        <InlineEdit
            value={`alpha`}
            onCommit={() => {}}
            width={240}
            ariaLabel={`field`}
        />
    );
    const editor = screen.getByRole(`textbox`, { name: `field` });
    expect(editor.style.width).toBe(`240px`);
    // Overflow-clip + nowrap markers must be present so typing beyond the
    // box scrolls horizontally instead of expanding the editor.
    expect(editor.className).toContain(`overflow-hidden`);
    expect(editor.className).toContain(`whitespace-nowrap`);
});

it(`keeps the typed text visible while an async onCommit is in flight`, async () => {
    let resolveCommit: (() => void) | undefined;
    const onCommit = vi.fn(
        () =>
            new Promise<void>((resolve) => {
                resolveCommit = resolve;
            })
    );
    // Parent does NOT update `value` until the promise resolves (mirrors a
    // server round-trip). The accepted edit must stay on screen meanwhile.
    render(<InlineEdit value={`alpha`} onCommit={onCommit} ariaLabel={`field`} />);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    act(() => {
        editor.focus();
    });
    editor.textContent = `bravo`;
    await act(async () => {
        fireEvent.keyDown(editor, { key: `Enter` });
        editor.blur();
    });
    expect(onCommit).toHaveBeenCalledWith(`bravo`);
    // While pending, the editor must show the typed text, not the stale prop.
    expect(editor.textContent).toBe(`bravo`);
    await act(async () => {
        resolveCommit?.();
    });
});

it(`restores the typed text, re-enters editing, and announces the error on a rejected commit`, async () => {
    const onCommit = vi.fn(() => Promise.reject(new Error(`Save failed`)));
    render(<InlineEdit value={`alpha`} onCommit={onCommit} ariaLabel={`field`} />);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    act(() => {
        editor.focus();
    });
    editor.textContent = `bravo`;
    await act(async () => {
        fireEvent.keyDown(editor, { key: `Enter` });
        editor.blur();
    });
    // The typed text is NOT lost when the commit fails.
    expect(editor.textContent).toBe(`bravo`);
    // The editor re-enters editing so the user can retry.
    expect(editor.className).toContain(`ring-2`);
    // The failure is announced through the alert live region.
    const alert = screen.getByTestId(`inline-edit-error`);
    expect(alert).toHaveTextContent(`Save failed`);
});

it(`clears the error announcement on cancel`, async () => {
    const onCommit = vi.fn(() => Promise.reject(new Error(`Save failed`)));
    render(<InlineEdit value={`alpha`} onCommit={onCommit} ariaLabel={`field`} />);
    const editor = screen.getByRole(`textbox`, { name: `field` });
    act(() => {
        editor.focus();
    });
    editor.textContent = `bravo`;
    await act(async () => {
        fireEvent.keyDown(editor, { key: `Enter` });
        editor.blur();
    });
    expect(screen.getByTestId(`inline-edit-error`)).toHaveTextContent(`Save failed`);
    act(() => {
        fireEvent.keyDown(editor, { key: `Escape` });
    });
    expect(screen.getByTestId(`inline-edit-error`)).toHaveTextContent(``);
    expect(editor.textContent).toBe(`alpha`);
});
