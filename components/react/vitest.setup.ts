import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeAll, vi } from "vitest";

// Several components (emoji picker, FileIcon, Monaco/Shiki-backed viewers)
// resolve their heavy dependencies through a dynamic `import()`, so the DOM
// only settles after that chunk has been transformed and evaluated. When the
// full 171-file suite runs in parallel (default forks pool), CPU contention
// makes that resolution take well over Testing Library's stock 1000 ms
// `asyncUtilTimeout`, so `waitFor` / `findBy*` intermittently time out even
// though the assertion itself is correct (each such test passes in isolation).
// Raising the ceiling only lets an async util wait longer before giving up — a
// query that resolves early still returns immediately — so this removes the
// load-dependent flakiness without slowing the happy path or weakening any
// assertion.
configure({ asyncUtilTimeout: 15000 });

afterEach(() => {
    cleanup();
});

beforeAll(() => {
    Object.defineProperty(window, `matchMedia`, {
        writable: true,
        value: vi.fn().mockImplementation((query) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn()
        }))
    });

    global.ResizeObserver = vi.fn().mockImplementation(() => ({
        observe: vi.fn(),
        unobserve: vi.fn(),
        disconnect: vi.fn()
    }));

    global.IntersectionObserver = vi.fn().mockImplementation(() => ({
        observe: vi.fn(),
        unobserve: vi.fn(),
        disconnect: vi.fn(),
        takeRecords: vi.fn().mockReturnValue([])
    })) as unknown as typeof IntersectionObserver;

    Element.prototype.scrollIntoView = vi.fn();
});
