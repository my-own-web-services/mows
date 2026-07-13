import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImageEditor from "./ImageEditor";

// jsdom implements neither pointer capture nor a laid-out getBoundingClientRect. The
// pointer-interaction tests below need both: capture so the handlers don't throw, and a
// non-zero rect so `getCanvasRelativeCoords`/`getDims` resolve real image-space coords.
beforeAll(() => {
    if (!Element.prototype.setPointerCapture) {
        Element.prototype.setPointerCapture = () => {};
        Element.prototype.releasePointerCapture = () => {};
        Element.prototype.hasPointerCapture = () => false;
    }
});

const RECT = { x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, toJSON: () => ({}) } as DOMRect;
const withFixedRect = (): (() => void) => {
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => RECT;
    return () => {
        Element.prototype.getBoundingClientRect = original;
    };
};

// jsdom does not provide the ImageData global; polyfill it so the component's
// `source instanceof ImageData` decode path resolves synchronously (no canvas
// getContext needed for an ImageData source).
if (typeof globalThis.ImageData === `undefined`) {
    class ImageDataPolyfill {
        readonly data: Uint8ClampedArray;
        readonly width: number;
        readonly height: number;
        readonly colorSpace = `srgb` as const;
        constructor(data: Uint8ClampedArray, width: number, height: number) {
            this.data = data;
            this.width = width;
            this.height = height;
        }
    }
    (globalThis as unknown as { ImageData: unknown }).ImageData = ImageDataPolyfill;
}

/** A real ImageData (polyfilled above) so the decode path resolves synchronously. */
const makeSource = (w = 8, h = 8): ImageData => {
    const data = new Uint8ClampedArray(w * h * 4);
    data.fill(128);
    return new ImageData(data, w, h);
}

describe(`ImageEditor`, () => {
    it(`renders the editing surface with the editing sidebar shown directly (no FAB)`, () => {
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={() => {}} />);
        expect(screen.getByTestId(`image-editor`)).toBeInTheDocument();
        // The sidebar + tabs are visible directly — there is no floating action button.
        expect(screen.queryByTestId(`open-editor`)).toBeNull();
        expect(screen.getByTestId(`editor-sidebar`)).toBeInTheDocument();
        expect(screen.getByTestId(`editor-tabs`)).toBeInTheDocument();
    });

    it(`shows the spot-removal panel on the Spot tab`, async () => {
        const user = userEvent.setup();
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={() => {}} />);
        await user.click(screen.getByTestId(`tab-spot`));
        expect(screen.getByTestId(`tab-spot`)).toHaveAttribute(`aria-selected`, `true`);
        expect(await screen.findByTestId(`spot-panel`)).toBeInTheDocument();
    });

    it(`hides the editing sidebar in readOnly mode`, () => {
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={() => {}} readOnly />);
        expect(screen.getByTestId(`image-editor`)).toBeInTheDocument();
        expect(screen.queryByTestId(`editor-sidebar`)).toBeNull();
    });

    it(`merges consumer strings over the English defaults`, () => {
        render(
            <ImageEditor
                source={makeSource()}
                edits={{}}
                onEditsChange={() => {}}
                strings={{ toolAdjustments: `Anpassungen` }}
            />,
        );
        // The adjustments tab's aria-label uses the (overridden) string.
        expect(screen.getByLabelText(`Anpassungen`)).toBeInTheDocument();
    });

    it(`does not emit edits on a no-op mount`, () => {
        const onEditsChange = vi.fn();
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={onEditsChange} />);
        // Mounting + decoding must not fire spurious edit changes (controlled-input contract).
        expect(onEditsChange).not.toHaveBeenCalled();
    });

    it(`nudges the selected censor region with arrow keys (#249 keyboard access)`, async () => {
        const user = userEvent.setup();
        const onEditsChange = vi.fn();
        render(
            <ImageEditor
                source={makeSource()}
                edits={{ censor_regions: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, kind: `black` }] }}
                onEditsChange={onEditsChange}
            />,
        );
        await user.click(screen.getByRole(`tab`, { name: `Censor` }));
        await user.click(screen.getByTestId(`censor-region-row`));
        onEditsChange.mockClear();
        // The overlay is a focusable role="application" surface (#249): arrow keys move the region.
        const overlay = screen.getByTestId(`censor-overlay`);
        expect(overlay).toHaveAttribute(`role`, `application`);
        expect(overlay).toHaveAttribute(`tabindex`, `0`);
        fireEvent.keyDown(overlay, { key: `ArrowRight` });
        expect(onEditsChange).toHaveBeenCalledTimes(1);
        const next = onEditsChange.mock.calls[0]![0] as { censor_regions: { x: number }[] };
        expect(next.censor_regions[0]!.x).toBeCloseTo(0.105, 5);
    });

    it(`moves the crop rectangle with arrow keys on the straighten tab (#249)`, async () => {
        const user = userEvent.setup();
        const onEditsChange = vi.fn();
        render(
            <ImageEditor
                source={makeSource()}
                edits={{ crop: { x: 0.2, y: 0.2, w: 0.4, h: 0.4 } }}
                onEditsChange={onEditsChange}
            />,
        );
        await user.click(screen.getByRole(`tab`, { name: `Straighten` }));
        fireEvent.keyDown(screen.getByTestId(`crop-overlay`), { key: `ArrowRight` });
        expect(onEditsChange).toHaveBeenCalled();
        const next = onEditsChange.mock.calls.at(-1)![0] as { crop: { x: number } | null };
        expect(next.crop).toBeTruthy();
        expect(next.crop!.x).toBeCloseTo(0.205, 5);
    });

    it(`places a heal spot at the image centre via keyboard on the spot tab (#249)`, async () => {
        const user = userEvent.setup();
        const onEditsChange = vi.fn();
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={onEditsChange} />);
        await user.click(screen.getByTestId(`tab-spot`));
        fireEvent.keyDown(await screen.findByTestId(`spot-overlay`), { key: `Enter` });
        expect(onEditsChange).toHaveBeenCalledTimes(1);
        const next = onEditsChange.mock.calls[0]![0] as { heal_spots: { target: number[] }[] };
        expect(next.heal_spots).toHaveLength(1);
        expect(next.heal_spots[0]!.target).toEqual([0.5, 0.5]);
    });

    it(`ignores auto-repeat keydowns so a held key places only ONE spot`, async () => {
        const user = userEvent.setup();
        const onEditsChange = vi.fn();
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={onEditsChange} />);
        await user.click(screen.getByTestId(`tab-spot`));
        const overlay = await screen.findByTestId(`spot-overlay`);
        // The initial keydown places the spot; every subsequent repeat=true event
        // (the OS key-repeat while the key is held) must be ignored.
        fireEvent.keyDown(overlay, { key: ` `, code: `Space` });
        fireEvent.keyDown(overlay, { key: ` `, code: `Space`, repeat: true });
        fireEvent.keyDown(overlay, { key: ` `, code: `Space`, repeat: true });
        expect(onEditsChange).toHaveBeenCalledTimes(1);
    });

    it(`exposes on-screen zoom controls for touch devices (#250)`, () => {
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={() => {}} />);
        // Wheel zoom is unavailable on touch; explicit +/- buttons must exist and be labelled.
        expect(screen.getByTestId(`zoom-in`)).toHaveAccessibleName(`Zoom in`);
        expect(screen.getByTestId(`zoom-out`)).toHaveAccessibleName(`Zoom out`);
    });

    it(`gives the preview canvas a dedicated image label, distinct from the sidebar (#256)`, () => {
        render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={() => {}} />);
        // The canvas is an image (role=img) named "Image preview" — NOT "Editing menu".
        const canvas = screen.getByRole(`img`, { name: `Image preview` });
        expect(canvas.tagName).toBe(`CANVAS`);
        // The sidebar keeps the editing-menu label; the two names no longer collide.
        expect(screen.getByTestId(`editor-sidebar`)).toHaveAttribute(`aria-label`, `Editing menu`);
    });

    it(`translates the censor kind in region rows instead of printing the raw value (#252)`, async () => {
        const user = userEvent.setup();
        render(
            <ImageEditor
                source={makeSource()}
                edits={{ censor_regions: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, kind: `blur` }] }}
                onEditsChange={() => {}}
                strings={{ censorBlur: `WEICHZEICHNEN` }}
            />,
        );
        await user.click(screen.getByRole(`tab`, { name: `Censor` }));
        // The row shows the (overridden) translated kind, never the raw `blur` data value.
        const row = screen.getByTestId(`censor-region-row`);
        expect(row).toHaveTextContent(`WEICHZEICHNEN`);
        expect(row.textContent).not.toContain(`blur`);
    });

    it(`localizes the curves point aria-label via the strings prop (#253)`, () => {
        render(
            <ImageEditor
                source={makeSource()}
                edits={{}}
                onEditsChange={() => {}}
                strings={{ curvesPointAriaLabel: `Punkt {index} von {total}` }}
            />,
        );
        // The tone-curve control points (Adjustments tab is default) get the localized label
        // with interpolated index/total — no longer hardcoded English.
        expect(screen.getAllByLabelText(/Punkt \d+ von \d+/).length).toBeGreaterThan(0);
    });

    it(`commits a heal-spot ring drag to onEditsChange ONCE, on release (#243)`, async () => {
        const restore = withFixedRect();
        try {
            const user = userEvent.setup();
            const onEditsChange = vi.fn();
            render(
                <ImageEditor
                    source={makeSource()}
                    edits={{
                        heal_spots: [
                            { target: [0.5, 0.5], source: [0.3, 0.3], radius: 0.05, feather: 0.4, kind: `heal` },
                        ],
                    }}
                    onEditsChange={onEditsChange}
                />,
            );
            await user.click(screen.getByTestId(`tab-spot`));
            const overlay = await screen.findByTestId(`spot-overlay`);
            // Grab the target ring (image centre) and drag it — every move used to write
            // straight through to onEditsChange, flooding undo/persistence.
            fireEvent.pointerDown(overlay, { clientX: 50, clientY: 50, pointerId: 1, button: 0 });
            fireEvent.pointerMove(overlay, { clientX: 60, clientY: 55, pointerId: 1 });
            fireEvent.pointerMove(overlay, { clientX: 70, clientY: 60, pointerId: 1 });
            fireEvent.pointerMove(overlay, { clientX: 80, clientY: 65, pointerId: 1 });
            // No commit yet — the drag is buffered locally.
            expect(onEditsChange).not.toHaveBeenCalled();
            fireEvent.pointerUp(overlay, { clientX: 80, clientY: 65, pointerId: 1 });
            // Exactly one commit, carrying the final ring position.
            expect(onEditsChange).toHaveBeenCalledTimes(1);
            const next = onEditsChange.mock.calls[0]![0] as { heal_spots: { target: number[] }[] };
            expect(next.heal_spots[0]!.target[0]).toBeCloseTo(0.8, 5);
            expect(next.heal_spots[0]!.target[1]).toBeCloseTo(0.65, 5);
        } finally {
            restore();
        }
    });

    it(`aborts an in-progress spot placement on pointercancel without committing (#241)`, async () => {
        const restore = withFixedRect();
        try {
            const user = userEvent.setup();
            const onEditsChange = vi.fn();
            render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={onEditsChange} />);
            await user.click(screen.getByTestId(`tab-spot`));
            const overlay = await screen.findByTestId(`spot-overlay`);
            // Start placing a new spot, then let a gesture take over (pointercancel).
            fireEvent.pointerDown(overlay, { clientX: 20, clientY: 20, pointerId: 1, button: 0 });
            fireEvent.pointerCancel(overlay, { pointerId: 1 });
            // A now-stale pointerup must not resurrect + commit the aborted placement.
            fireEvent.pointerUp(overlay, { clientX: 20, clientY: 20, pointerId: 1 });
            expect(onEditsChange).not.toHaveBeenCalled();
        } finally {
            restore();
        }
    });

    it(`never swallows an export failure silently when no onError is provided (#257)`, async () => {
        const spy = vi.spyOn(console, `error`).mockImplementation(() => {});
        try {
            render(<ImageEditor source={makeSource()} edits={{}} onEditsChange={() => {}} />);
            // jsdom has no real 2D canvas, so the client-side render throws; without an
            // onError handler the component must log rather than fail silently.
            fireEvent.click(screen.getByTestId(`export-image`));
            await waitFor(() => expect(spy).toHaveBeenCalled());
        } finally {
            spy.mockRestore();
        }
    });
});
