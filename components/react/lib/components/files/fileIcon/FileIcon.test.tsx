import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getIconForFilePath } from "vscode-material-icons";
import FileIcon from "./FileIcon";

// Sanity-check the upstream resolver is wired up: if these stop returning
// the expected icon names the assertions below need to be revisited.
describe(`getIconForFilePath upstream contract`, () => {
    it(`resolves extensions, exact names, and the default fallback`, () => {
        expect(getIconForFilePath(`app.ts`)).toBe(`typescript`);
        expect(getIconForFilePath(`Dockerfile`)).toBe(`docker`);
        expect(getIconForFilePath(`README.md`)).toBe(`readme`);
        expect(getIconForFilePath(`package.json`)).toBe(`nodejs`);
        expect(getIconForFilePath(`thing.unknownzzz`)).toBe(`file`);
    });
});

describe(`FileIcon`, () => {
    it(`resolves a file extension to the matching icon`, async () => {
        render(<FileIcon fileName={`app.ts`} size={24} />);
        // findByRole (with no explicit role filter) waits for the lazy-loaded
        // icon map to resolve. The default mode is decorative (alt="") so
        // we query by CSS selector rather than role="img" to avoid the
        // implicit accessible-name filter hiding alt="" images.
        const { container } = render(<FileIcon fileName={`app.ts`} size={24} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        const img = container.querySelector(`img`)!;
        expect(img).toHaveAttribute(`alt`, ``);
        expect(img.getAttribute(`src`)).toBeTruthy();
    });

    it(`prefers an exact file-name match over extension`, async () => {
        // `package.json` would resolve to the json icon by extension, but the
        // upstream fileNames table wins and returns the nodejs icon. Compare
        // against a bare data.json to prove the URLs differ.
        const { rerender, container } = render(<FileIcon fileName={`package.json`} size={24} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        const packageSrc = container.querySelector(`img`)!.getAttribute(`src`);
        rerender(<FileIcon fileName={`data.json`} size={24} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)!.getAttribute(`src`)).not.toBe(packageSrc);
        });
    });

    it(`renders the default file icon for unknown extensions`, async () => {
        // Upstream maps the unknown extension to the `file` icon, which the
        // package ships — so we expect a real <img>, not the lucide fallback.
        const { container } = render(<FileIcon fileName={`thing.unknownzzz`} size={24} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        // Decorative by default — alt is empty.
        expect(container.querySelector(`img`)).toHaveAttribute(`alt`, ``);
    });

    it(`forwards the size prop to the rendered image`, async () => {
        const { container } = render(<FileIcon fileName={`app.ts`} size={48} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        const img = container.querySelector(`img`)!;
        expect(img).toHaveAttribute(`width`, `48`);
        expect(img).toHaveAttribute(`height`, `48`);
    });

    it(`re-resolves when fileName changes`, async () => {
        const { rerender, container } = render(<FileIcon fileName={`app.ts`} size={24} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        const firstSrc = container.querySelector(`img`)!.getAttribute(`src`);
        rerender(<FileIcon fileName={`README.md`} size={24} />);
        await waitFor(() => {
            const img = container.querySelector(`img`);
            expect(img).not.toBeNull();
            expect(img!.getAttribute(`src`)).not.toBe(firstSrc);
        });
    });

    it(`switches to the lucide fallback when the image load fails`, async () => {
        const { container } = render(<FileIcon fileName={`app.ts`} size={24} />);
        // Wait for the icon map to load so there is an <img> to fire an error on.
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        fireEvent.error(container.querySelector(`img`)!);
        expect(container.querySelector(`img`)).toBeNull();
        expect(container.querySelector(`svg.lucide-file`)).toBeInTheDocument();
    });

    // --- a11y: decorative vs labelled modes ---

    it(`is decorative by default — img has alt="" so screen readers skip it`, async () => {
        const { container } = render(<FileIcon fileName={`app.ts`} size={24} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        expect(container.querySelector(`img`)).toHaveAttribute(`alt`, ``);
    });

    it(`exposes the provided alt text when used as a standalone labelled icon`, async () => {
        const { container } = render(
            <FileIcon fileName={`app.ts`} size={24} alt={`TypeScript source file`} />
        );
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        expect(container.querySelector(`img`)).toHaveAttribute(`alt`, `TypeScript source file`);
        // With a real alt text the element is reachable by role.
        expect(screen.getByRole(`img`, { name: `TypeScript source file` })).toBeInTheDocument();
    });

    it(`lucide fallback is aria-hidden when no alt is provided (decorative mode)`, async () => {
        // Simulate a load failure so the lucide branch renders.
        const { container } = render(<FileIcon fileName={`app.ts`} size={24} />);
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        fireEvent.error(container.querySelector(`img`)!);
        const svg = container.querySelector(`svg.lucide-file`);
        expect(svg).toBeInTheDocument();
        expect(svg).toHaveAttribute(`aria-hidden`, `true`);
    });

    it(`lucide fallback carries aria-label when alt is provided`, async () => {
        const { container } = render(
            <FileIcon fileName={`app.ts`} size={24} alt={`TypeScript source file`} />
        );
        await waitFor(() => {
            expect(container.querySelector(`img`)).not.toBeNull();
        });
        fireEvent.error(container.querySelector(`img`)!);
        const svg = container.querySelector(`svg.lucide-file`);
        expect(svg).toBeInTheDocument();
        expect(svg).toHaveAttribute(`aria-label`, `TypeScript source file`);
    });
});
