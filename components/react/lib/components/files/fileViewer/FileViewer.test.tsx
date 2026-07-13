import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Stub the lazy children so the dispatch test doesn't try to load shaka or
// three.js. The stubs render distinctive testids the assertions can match.
vi.mock(`./formats/imageViewer/ImageViewer`, () => ({
    default: ({ src, embedded }: { readonly src: string; readonly embedded?: boolean }) => (
        <div data-testid={`stub-image`} data-embedded={embedded ? `true` : `false`}>
            {src}
        </div>
    )
}));
vi.mock(`./formats/image360Viewer/Image360Viewer`, () => ({
    default: ({ src }: { readonly src: string }) => (
        <div data-testid={`stub-image360`}>{src}</div>
    )
}));
vi.mock(`./formats/videoViewer/VideoViewer`, () => ({
    default: ({ src, mimeType }: { readonly src: string; readonly mimeType: string }) => (
        <div data-testid={`stub-video`}>
            {mimeType}::{src}
        </div>
    )
}));

import FileViewer from "./FileViewer";

describe(`FileViewer dispatch`, () => {
    it(`renders ImageViewer for image/* without is360`, async () => {
        render(
            <FileViewer name={`a.png`} mimeType={`image/png`} src={`/p.png`} />
        );
        await screen.findByTestId(`stub-image`);
        expect(screen.queryByTestId(`stub-image360`)).not.toBeInTheDocument();
        expect(screen.queryByTestId(`stub-video`)).not.toBeInTheDocument();
    });

    it(`renders Image360Viewer for image/* when is360 is true`, async () => {
        render(
            <FileViewer name={`pano.jpg`} mimeType={`image/jpeg`} src={`/p.jpg`} is360 />
        );
        await screen.findByTestId(`stub-image360`);
        expect(screen.queryByTestId(`stub-image`)).not.toBeInTheDocument();
        expect(screen.queryByTestId(`stub-video`)).not.toBeInTheDocument();
    });

    it(`renders VideoViewer for any video/* mime type`, async () => {
        render(
            <FileViewer name={`a.mp4`} mimeType={`video/mp4`} src={`/a.mp4`} />
        );
        const stub = await screen.findByTestId(`stub-video`);
        expect(stub).toHaveTextContent(`video/mp4::/a.mp4`);
    });

    it(`renders VideoViewer for DASH and HLS manifest mime types`, async () => {
        const { rerender } = render(
            <FileViewer
                name={`m.mpd`}
                mimeType={`application/dash+xml`}
                src={`/m.mpd`}
            />
        );
        await waitFor(() =>
            expect(screen.getByTestId(`stub-video`)).toHaveTextContent(`application/dash+xml`)
        );
        rerender(
            <FileViewer
                name={`m.m3u8`}
                mimeType={`application/vnd.apple.mpegurl`}
                src={`/m.m3u8`}
            />
        );
        await waitFor(() =>
            expect(screen.getByTestId(`stub-video`)).toHaveTextContent(
                `application/vnd.apple.mpegurl`
            )
        );
    });

    it(`falls back to the name when no viewer matches`, () => {
        render(<FileViewer name={`doc.pdf`} mimeType={`application/pdf`} src={`/d.pdf`} />);
        expect(screen.getByText(`doc.pdf`)).toBeInTheDocument();
        expect(screen.queryByTestId(`stub-video`)).not.toBeInTheDocument();
        expect(screen.queryByTestId(`stub-image`)).not.toBeInTheDocument();
    });

    it(`forwards embedded to ImageViewer for many-instance contexts`, async () => {
        render(
            <FileViewer name={`thumb.png`} mimeType={`image/png`} src={`/t.png`} embedded />
        );
        const stub = await screen.findByTestId(`stub-image`);
        expect(stub).toHaveAttribute(`data-embedded`, `true`);
    });

    it(`defaults embedded to false when omitted`, async () => {
        render(<FileViewer name={`big.png`} mimeType={`image/png`} src={`/b.png`} />);
        const stub = await screen.findByTestId(`stub-image`);
        expect(stub).toHaveAttribute(`data-embedded`, `false`);
    });

    it(`renders the explicit fallback when provided and nothing matches`, () => {
        render(
            <FileViewer
                name={`doc.pdf`}
                mimeType={`application/pdf`}
                src={`/d.pdf`}
                fallback={<span data-testid={`custom-fallback`}>custom</span>}
            />
        );
        expect(screen.getByTestId(`custom-fallback`)).toBeInTheDocument();
    });

    it(`truncates a long unbreakable fallback name so it can't overflow`, () => {
        // Finding 270: the name fallback must not blow out the viewer bounds
        // (e.g. inside a ResourceList grid cell) with an unbreakable filename.
        const longName = `${`a`.repeat(300)}.bin`;
        render(<FileViewer name={longName} mimeType={`application/octet-stream`} src={`/x.bin`} />);
        const label = screen.getByText(longName);
        expect(label).toHaveClass(`truncate`);
        expect(label).toHaveClass(`max-w-full`);
        // The full name stays available via the title attribute.
        expect(label).toHaveAttribute(`title`, longName);
    });
});
