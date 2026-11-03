import "@testing-library/jest-dom/vitest";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import baseEn from "../../lib/languages/en-US/default";
import {
    MowsContext,
    type MowsContextType
} from "../../lib/mowsContext/MowsContext";
import {
    Sidebar,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarTrigger
} from "./sidebar";

// Render the Sidebar inside a resizable provider. The fixed-position div
// inside the primitive is the one we measure for width / class assertions.
const renderResizable = (
    overrides: Parameters<typeof SidebarProvider>[0] = {}
) =>
    render(
        <SidebarProvider
            resizable
            defaultWidthPx={256}
            minWidthPx={160}
            maxWidthPx={512}
            {...overrides}
        >
            <Sidebar />
        </SidebarProvider>
    );

const getFixedSidebar = (): HTMLElement => {
    const el = document.querySelector(`.fixed.inset-y-0`);
    if (!el) throw new Error(`fixed sidebar wrapper not found`);
    return el as HTMLElement;
};

const getHandle = (): HTMLElement => {
    const el = document.querySelector(`[data-sidebar="resize-handle"]`);
    if (!el) throw new Error(`resize handle not found`);
    return el as HTMLElement;
};

const getCssVar = (): string => {
    const wrapper = document.querySelector(
        `.group\\/sidebar-wrapper`
    ) as HTMLElement | null;
    return wrapper?.style.getPropertyValue(`--sidebar-width`) ?? ``;
};

const readWidthCookie = (): number | null => {
    const m = document.cookie.match(/(?:^|; )sidebar_width=(\d+)/);
    return m ? Number(m[1]) : null;
};

const drag = (handle: HTMLElement, startX: number, endX: number) => {
    act(() => {
        handle.dispatchEvent(
            new PointerEvent(`pointerdown`, {
                clientX: startX,
                button: 0,
                bubbles: true,
                cancelable: true
            })
        );
    });
    act(() => {
        window.dispatchEvent(
            new PointerEvent(`pointermove`, { clientX: endX, bubbles: true })
        );
    });
    act(() => {
        window.dispatchEvent(
            new PointerEvent(`pointerup`, { clientX: endX, bubbles: true })
        );
    });
};

describe(`Sidebar (resizable)`, () => {
    beforeEach(() => {
        // Clear any persisted width from previous tests.
        document.cookie = `sidebar_width=; path=/; max-age=0`;
    });

    afterEach(() => {
        document.cookie = `sidebar_width=; path=/; max-age=0`;
    });

    it(`uses Tailwind v4 var() syntax so width actually applies`, () => {
        // Regression guard: w-[--sidebar-width] emits `width: --sidebar-width`
        // (invalid) on Tailwind v4. The fix is w-(--sidebar-width).
        renderResizable();
        const cls = getFixedSidebar().className;
        expect(cls).toContain(`w-(--sidebar-width)`);
        expect(cls).not.toContain(`w-[--sidebar-width]`);
    });

    it(`seeds --sidebar-width from defaultWidthPx`, () => {
        renderResizable({ defaultWidthPx: 240 });
        expect(getCssVar()).toBe(`240px`);
    });

    it(`renders the resize handle when resizable`, () => {
        renderResizable();
        expect(getHandle()).toBeInTheDocument();
    });

    it(`positions the handle flush INSIDE the edge (no straddling pseudo that overflows)`, () => {
        // Regression guard for the overflow bug: the old handle put a 4px bar at
        // the edge and a `left-1/2 -translate-x-1/2 w-4` pseudo centered ON the
        // edge, so the ~16px hit area poked ~6px PAST the sidebar's scroll box
        // and tripped the e2e overflow gate. The fix pins both the hit area and
        // the visible line WITHIN the box: the handle is an 8px column tucked
        // against the inner edge (`right-0` on a left sidebar) and the pseudo is
        // a 2px line pinned to that same edge (`after:right-0`) — never a
        // centered/translated pseudo.
        renderResizable();
        const cls = getHandle().className;
        // New within-bounds geometry.
        expect(cls).toContain(`w-2`);
        expect(cls).toContain(`right-0`);
        expect(cls).toContain(`after:right-0`);
        expect(cls).toContain(`after:w-[2px]`);
        expect(cls).toContain(`focus-visible:ring-inset`);
        // Old straddling geometry must be gone.
        expect(cls).not.toContain(`after:left-1/2`);
        expect(cls).not.toContain(`after:-translate-x-1/2`);
        expect(cls).not.toContain(`after:w-4`);
    });

    it(`pins the handle to the LEFT edge (inside) for a right-side sidebar`, () => {
        // Mirror image: a right sidebar's inner edge is on its left, so the
        // handle and its line hug `left-0` / `after:left-0` — still fully inside.
        render(
            <SidebarProvider resizable defaultWidthPx={256} minWidthPx={160} maxWidthPx={512}>
                <Sidebar side={`right`} />
            </SidebarProvider>
        );
        const handles = document.querySelectorAll(
            `[data-sidebar="resize-handle"]`
        );
        const cls = (handles[handles.length - 1] as HTMLElement).className;
        expect(cls).toContain(`left-0`);
        expect(cls).toContain(`after:left-0`);
        expect(cls).not.toContain(`after:right-0`);
    });

    it(`renders the resize handle by default (resizable is on unless opted out)`, () => {
        // No `resizable` prop: every MOWS sidebar is resizable by default.
        render(
            <SidebarProvider>
                <Sidebar />
            </SidebarProvider>
        );
        expect(
            document.querySelector(`[data-sidebar="resize-handle"]`)
        ).toBeInTheDocument();
    });

    it(`does not render the resize handle when resizable is false`, () => {
        render(
            <SidebarProvider resizable={false}>
                <Sidebar />
            </SidebarProvider>
        );
        expect(
            document.querySelector(`[data-sidebar="resize-handle"]`)
        ).toBeNull();
    });

    it(`does not render the resize handle in mobile (sheet) mode`, () => {
        // Below the 768px breakpoint the Sidebar renders as an off-canvas Sheet,
        // which has no draggable edge — the handle must not exist at all.
        const originalWidth = window.innerWidth;
        Object.defineProperty(window, `innerWidth`, {
            configurable: true,
            writable: true,
            value: 400
        });
        try {
            render(
                <SidebarProvider resizable>
                    <Sidebar />
                </SidebarProvider>
            );
            // The desktop fixed wrapper (and thus its handle) is not rendered.
            expect(document.querySelector(`.fixed.inset-y-0`)).toBeNull();
            expect(
                document.querySelector(`[data-sidebar="resize-handle"]`)
            ).toBeNull();
        } finally {
            Object.defineProperty(window, `innerWidth`, {
                configurable: true,
                writable: true,
                value: originalWidth
            });
        }
    });

    it(`hides the resize handle while collapsed to the icon strip`, () => {
        // In `collapsible="icon"` the collapsed state shrinks the sidebar to a
        // fixed icon rail (`data-collapsible="icon"`); the handle must not be
        // draggable there. It stays in the DOM but is hidden via the
        // `group-data-[collapsible=icon]:hidden` class the group applies.
        render(
            <SidebarProvider resizable defaultOpen={false}>
                <Sidebar collapsible={`icon`} />
            </SidebarProvider>
        );
        const sidebar = document.querySelector(`.group.peer`) as HTMLElement;
        // Collapsed + icon mode => the group advertises data-collapsible=icon,
        // which is what the handle's hide class keys off.
        expect(sidebar).toHaveAttribute(`data-state`, `collapsed`);
        expect(sidebar).toHaveAttribute(`data-collapsible`, `icon`);
        expect(getHandle().className).toContain(
            `group-data-[collapsible=icon]:hidden`
        );
    });

    it(`updates width and persists to cookie on drag`, () => {
        renderResizable({ defaultWidthPx: 256 });
        drag(getHandle(), 256, 356);
        expect(getCssVar()).toBe(`356px`);
        expect(readWidthCookie()).toBe(356);
    });

    it(`clamps drag to maxWidthPx`, () => {
        renderResizable({ defaultWidthPx: 256, maxWidthPx: 400 });
        drag(getHandle(), 256, 9999);
        expect(getCssVar()).toBe(`400px`);
        expect(readWidthCookie()).toBe(400);
    });

    it(`clamps drag to minWidthPx`, () => {
        renderResizable({ defaultWidthPx: 256, minWidthPx: 200 });
        drag(getHandle(), 256, -9999);
        expect(getCssVar()).toBe(`200px`);
        expect(readWidthCookie()).toBe(200);
    });

    it(`double-clicking the handle resets to defaultWidthPx`, () => {
        renderResizable({ defaultWidthPx: 256 });
        drag(getHandle(), 256, 380);
        expect(getCssVar()).toBe(`380px`);

        act(() => {
            getHandle().dispatchEvent(
                new MouseEvent(`dblclick`, { bubbles: true })
            );
        });

        expect(getCssVar()).toBe(`256px`);
        expect(readWidthCookie()).toBe(256);
    });

    it(`restores the persisted width from cookie on mount`, () => {
        document.cookie = `sidebar_width=312; path=/`;
        renderResizable({ defaultWidthPx: 256 });
        expect(getCssVar()).toBe(`312px`);
    });

    it(`re-clamps a persisted width that falls outside new bounds`, () => {
        document.cookie = `sidebar_width=800; path=/`;
        renderResizable({ defaultWidthPx: 256, maxWidthPx: 500 });
        expect(getCssVar()).toBe(`500px`);
    });

    it(`drags inward when the sidebar is on the right`, () => {
        renderResizable({ defaultWidthPx: 256 });
        // Side is set on the <Sidebar /> child, but our renderResizable only
        // mounts the left-side default. Re-render with side="right".
        render(
            <SidebarProvider resizable defaultWidthPx={256}>
                <Sidebar side={`right`} />
            </SidebarProvider>
        );
        // Two providers now; grab the right-side handle (last one rendered).
        const handles = document.querySelectorAll(
            `[data-sidebar="resize-handle"]`
        );
        const rightHandle = handles[handles.length - 1] as HTMLElement;
        // On the right side, dragging left (decreasing clientX) grows width.
        drag(rightHandle, 1000, 900);
        // The right-side provider should reflect the new width.
        const wrappers = document.querySelectorAll(`.group\\/sidebar-wrapper`);
        const lastWrapper = wrappers[wrappers.length - 1] as HTMLElement;
        expect(lastWrapper.style.getPropertyValue(`--sidebar-width`)).toBe(
            `356px`
        );
    });

    const pressKey = (handle: HTMLElement, key: string) => {
        act(() => {
            handle.dispatchEvent(
                new KeyboardEvent(`keydown`, { key, bubbles: true, cancelable: true })
            );
        });
    };

    it(`resizes with the arrow keys (keyboard operability of the separator)`, () => {
        renderResizable({ defaultWidthPx: 256 });
        const handle = getHandle();
        // Left sidebar: ArrowRight grows, ArrowLeft shrinks — same direction a
        // drag would move for this side.
        pressKey(handle, `ArrowRight`);
        expect(getCssVar()).toBe(`272px`);
        pressKey(handle, `ArrowLeft`);
        expect(getCssVar()).toBe(`256px`);
    });

    it(`jumps to min / max with Home / End`, () => {
        renderResizable({ defaultWidthPx: 256, minWidthPx: 160, maxWidthPx: 512 });
        const handle = getHandle();
        pressKey(handle, `End`);
        expect(getCssVar()).toBe(`512px`);
        pressKey(handle, `Home`);
        expect(getCssVar()).toBe(`160px`);
    });

    it(`is focusable and exposes an accessible name`, () => {
        renderResizable();
        const handle = getHandle();
        expect(handle).toHaveAttribute(`tabindex`, `0`);
        expect(handle).toHaveAccessibleName();
    });

    it(`pointercancel ends the drag and restores page-wide user-select`, () => {
        renderResizable({ defaultWidthPx: 256 });
        const handle = getHandle();
        act(() => {
            handle.dispatchEvent(
                new PointerEvent(`pointerdown`, {
                    clientX: 256,
                    button: 0,
                    bubbles: true,
                    cancelable: true
                })
            );
        });
        act(() => {
            window.dispatchEvent(
                new PointerEvent(`pointermove`, { clientX: 356, bubbles: true })
            );
        });
        expect(getCssVar()).toBe(`356px`);
        expect(document.body.style.userSelect).toBe(`none`);
        // Browser cancels the gesture (touch/pen) — only pointercancel fires.
        act(() => {
            window.dispatchEvent(
                new PointerEvent(`pointercancel`, { clientX: 356, bubbles: true })
            );
        });
        expect(document.body.style.userSelect).toBe(``);
        expect(document.body.style.cursor).toBe(``);
        // Listeners are gone: a later move must not keep resizing.
        act(() => {
            window.dispatchEvent(
                new PointerEvent(`pointermove`, { clientX: 500, bubbles: true })
            );
        });
        expect(getCssVar()).toBe(`356px`);
    });

    it(`unmounting mid-drag tears down listeners and restores user-select`, () => {
        const { unmount } = renderResizable({ defaultWidthPx: 256 });
        const handle = getHandle();
        act(() => {
            handle.dispatchEvent(
                new PointerEvent(`pointerdown`, {
                    clientX: 256,
                    button: 0,
                    bubbles: true,
                    cancelable: true
                })
            );
        });
        expect(document.body.style.userSelect).toBe(`none`);
        act(() => {
            unmount();
        });
        expect(document.body.style.userSelect).toBe(``);
        expect(document.body.style.cursor).toBe(``);
    });
});

describe(`Sidebar (appearance)`, () => {
    const renderMenu = (
        appearance?: Parameters<typeof SidebarProvider>[0][`appearance`]
    ) =>
        render(
            <SidebarProvider appearance={appearance}>
                <Sidebar>
                    <SidebarHeader>Brand</SidebarHeader>
                    <SidebarGroup data-testid={`grp`}>
                        <SidebarGroupContent>
                            <SidebarMenu>
                                <SidebarMenuItem>
                                    <SidebarMenuButton>Item</SidebarMenuButton>
                                </SidebarMenuItem>
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>
                    <SidebarFooter>Account</SidebarFooter>
                </Sidebar>
            </SidebarProvider>
        );

    const group = (): HTMLElement =>
        document.querySelector(`[data-sidebar="group"]`) as HTMLElement;
    const menuButton = (): HTMLElement =>
        document.querySelector(`[data-sidebar="menu-button"]`) as HTMLElement;
    const header = (): HTMLElement =>
        document.querySelector(`[data-sidebar="header"]`) as HTMLElement;
    const footer = (): HTMLElement =>
        document.querySelector(`[data-sidebar="footer"]`) as HTMLElement;

    it(`defaults to the inset "pill" look (group/header/footer padded, button rounded)`, () => {
        renderMenu();
        expect(group().className).toContain(`p-2`);
        expect(group().className).not.toContain(`px-0`);
        expect(header().className).not.toContain(`px-0`);
        expect(footer().className).not.toContain(`p-0`);
        expect(menuButton().className).toContain(`rounded-md`);
        expect(menuButton().className).not.toContain(`rounded-none`);
    });

    it(`flush: items/header span full width; footer is fully flush (bottom too); button drops its radius`, () => {
        renderMenu(`flush`);
        // Full-bleed: group + header drop horizontal padding; the footer
        // (account/PrimaryMenu) drops ALL padding so it sits flush with the
        // sidebar's bottom edge (no gap underneath), not just left/right.
        expect(group().className).toContain(`px-0`);
        expect(header().className).toContain(`px-0`);
        // Exact class tokens — `className.includes("p-2")` would false-match the
        // "p-2" inside "gap-2", so split and compare whole classes.
        const footerClasses = footer().className.split(/\s+/);
        expect(footerClasses).toContain(`p-0`);
        expect(footerClasses).not.toContain(`p-2`);
        expect(menuButton().className).toContain(`rounded-none`);
    });
});

// The toggle label + the mobile sheet title/description come from the lib
// translation, read optionally so the primitive works provider-free (unit
// tests) with an English fallback.
describe(`Sidebar (i18n labels)`, () => {
    it(`names the SidebarTrigger from the translated toggle-sidebar string`, () => {
        render(
            <SidebarProvider>
                <SidebarTrigger />
            </SidebarProvider>
        );
        expect(
            document.querySelector(`[data-sidebar="trigger"]`)
        ).toHaveAccessibleName(`Toggle Sidebar`);
    });

    it(`names the resize rail from the translated drag-to-resize string`, () => {
        render(
            <SidebarProvider resizable defaultWidthPx={256} minWidthPx={160} maxWidthPx={512}>
                <Sidebar />
            </SidebarProvider>
        );
        const handle = document.querySelector(`[data-sidebar="resize-handle"]`);
        expect(handle).toHaveAttribute(
            `aria-label`,
            `Drag or use arrow keys to resize · double-click to reset`
        );
    });
});

// A drag is a pointermove-frequency hot path. It must NOT churn React state or
// re-serialize the cookie on every move — only once on release. We assert this
// via the cookie write count (a proxy for `setWidthPx` running) rather than by
// counting renders, which is what the fix actually optimizes.
describe(`Sidebar (resizable perf)`, () => {
    beforeEach(() => {
        document.cookie = `sidebar_width=; path=/; max-age=0`;
    });
    afterEach(() => {
        document.cookie = `sidebar_width=; path=/; max-age=0`;
    });

    it(`previews width during the drag but commits the cookie only on pointerup`, () => {
        renderResizable({ defaultWidthPx: 256 });
        const handle = getHandle();

        act(() => {
            handle.dispatchEvent(
                new PointerEvent(`pointerdown`, {
                    clientX: 256,
                    button: 0,
                    bubbles: true,
                    cancelable: true
                })
            );
        });
        // Several moves: the CSS var tracks the cursor live...
        act(() => {
            window.dispatchEvent(
                new PointerEvent(`pointermove`, { clientX: 300, bubbles: true })
            );
        });
        expect(getCssVar()).toBe(`300px`);
        act(() => {
            window.dispatchEvent(
                new PointerEvent(`pointermove`, { clientX: 340, bubbles: true })
            );
        });
        expect(getCssVar()).toBe(`340px`);
        // ...but nothing is persisted until release.
        expect(readWidthCookie()).toBeNull();

        act(() => {
            window.dispatchEvent(
                new PointerEvent(`pointerup`, { clientX: 340, bubbles: true })
            );
        });
        expect(readWidthCookie()).toBe(340);
        expect(getCssVar()).toBe(`340px`);
    });

    it(`does not animate the gap element's width when resizable (no rubber-banding)`, () => {
        renderResizable();
        // The gap div is the sibling of the fixed sidebar inside the peer group.
        const gap = document.querySelector(
            `.group.peer > div:first-child`
        ) as HTMLElement | null;
        expect(gap).not.toBeNull();
        expect(gap!.className).not.toContain(`transition-[width]`);
    });

    it(`keeps the gap width transition for a non-resizable sidebar (collapse animates)`, () => {
        render(
            <SidebarProvider resizable={false}>
                <Sidebar />
            </SidebarProvider>
        );
        const gap = document.querySelector(
            `.group.peer > div:first-child`
        ) as HTMLElement | null;
        expect(gap).not.toBeNull();
        expect(gap!.className).toContain(`transition-[width]`);
    });
});

// The global Ctrl/Cmd+B toggle must yield to text-editing surfaces, where the
// same chord means "bold". Without the guard it would preventDefault() and
// swallow the editor's own shortcut.
describe(`Sidebar (toggle shortcut target guard)`, () => {
    const clearStateCookie = () => {
        document.cookie = `sidebar_state=; path=/; max-age=0`;
    };
    beforeEach(clearStateCookie);
    afterEach(clearStateCookie);

    const pressToggle = (target: Element) => {
        act(() => {
            target.dispatchEvent(
                new KeyboardEvent(`keydown`, {
                    key: `b`,
                    ctrlKey: true,
                    bubbles: true,
                    cancelable: true
                })
            );
        });
    };

    it(`toggles the sidebar for Ctrl+B fired from a non-editable element`, () => {
        render(
            <SidebarProvider defaultOpen>
                <Sidebar>
                    <div data-testid={`plain`} tabIndex={-1} />
                </Sidebar>
            </SidebarProvider>
        );
        const sidebar = document.querySelector(`.group.peer`) as HTMLElement;
        expect(sidebar).toHaveAttribute(`data-state`, `expanded`);
        pressToggle(document.querySelector(`[data-testid="plain"]`)!);
        expect(sidebar).toHaveAttribute(`data-state`, `collapsed`);
    });

    it(`ignores Ctrl+B fired from an input/textarea/contenteditable so editors keep bold`, () => {
        render(
            <SidebarProvider defaultOpen>
                <Sidebar />
                <textarea data-testid={`ta`} />
                <div
                    data-testid={`ce`}
                    contentEditable
                    suppressContentEditableWarning
                />
            </SidebarProvider>
        );
        const sidebar = document.querySelector(`.group.peer`) as HTMLElement;
        expect(sidebar).toHaveAttribute(`data-state`, `expanded`);

        const textarea = document.querySelector(`[data-testid="ta"]`)!;
        const editorEvent = new KeyboardEvent(`keydown`, {
            key: `b`,
            ctrlKey: true,
            bubbles: true,
            cancelable: true
        });
        act(() => {
            textarea.dispatchEvent(editorEvent);
        });
        // Not toggled AND not swallowed (the editor can still act on it).
        expect(sidebar).toHaveAttribute(`data-state`, `expanded`);
        expect(editorEvent.defaultPrevented).toBe(false);

        pressToggle(document.querySelector(`[data-testid="ce"]`)!);
        expect(sidebar).toHaveAttribute(`data-state`, `expanded`);
    });
});

// Open/collapsed state persistence: the cookie is now READ on mount (it was
// write-only before), so a reload restores the last collapse state. Cookies
// are also namespaced by the app's `storagePrefix` so two apps on one origin
// don't clobber each other.
describe(`Sidebar (state persistence + namespacing)`, () => {
    const buildContext = (storagePrefix: string): MowsContextType =>
        ({
            storagePrefix,
            t: baseEn,
            auth: {} as never,
            authConfigured: false
        } as unknown as MowsContextType);

    const clearCookies = () => {
        for (const name of [
            `sidebar_state`,
            `sidebar_width`,
            `app-a_sidebar_state`,
            `app-a_sidebar_width`,
            `app-b_sidebar_state`
        ]) {
            document.cookie = `${name}=; path=/; max-age=0`;
        }
    };
    beforeEach(clearCookies);
    afterEach(clearCookies);

    it(`initializes the open state from the persisted cookie (survives reload)`, () => {
        document.cookie = `sidebar_state=false; path=/`;
        render(
            <SidebarProvider defaultOpen>
                <Sidebar />
            </SidebarProvider>
        );
        // defaultOpen is true, but the cookie says collapsed and wins.
        const sidebar = document.querySelector(`.group.peer`) as HTMLElement;
        expect(sidebar).toHaveAttribute(`data-state`, `collapsed`);
    });

    it(`falls back to defaultOpen when no state cookie is present`, () => {
        render(
            <SidebarProvider defaultOpen={false}>
                <Sidebar />
            </SidebarProvider>
        );
        const sidebar = document.querySelector(`.group.peer`) as HTMLElement;
        expect(sidebar).toHaveAttribute(`data-state`, `collapsed`);
    });

    it(`namespaces the width cookie with the app storagePrefix`, () => {
        render(
            <MowsContext.Provider value={buildContext(`app-a`)}>
                <SidebarProvider resizable defaultWidthPx={256} minWidthPx={160} maxWidthPx={512}>
                    <Sidebar />
                </SidebarProvider>
            </MowsContext.Provider>
        );
        drag(getHandle(), 256, 320);
        expect(document.cookie).toContain(`app-a_sidebar_width=320`);
        // The un-prefixed key is NOT written, so a sibling app is untouched.
        expect(document.cookie).not.toMatch(/(?:^|; )sidebar_width=/);
    });

    it(`reads the namespaced width cookie back on mount`, () => {
        document.cookie = `app-a_sidebar_width=300; path=/`;
        render(
            <MowsContext.Provider value={buildContext(`app-a`)}>
                <SidebarProvider resizable defaultWidthPx={256} minWidthPx={160} maxWidthPx={512}>
                    <Sidebar />
                </SidebarProvider>
            </MowsContext.Provider>
        );
        expect(getCssVar()).toBe(`300px`);
    });

    it(`does not read another app's namespaced state cookie`, () => {
        // app-b collapsed it, but we mount app-a with no cookie of its own.
        document.cookie = `app-b_sidebar_state=false; path=/`;
        render(
            <MowsContext.Provider value={buildContext(`app-a`)}>
                <SidebarProvider defaultOpen>
                    <Sidebar />
                </SidebarProvider>
            </MowsContext.Provider>
        );
        const sidebar = document.querySelector(`.group.peer`) as HTMLElement;
        expect(sidebar).toHaveAttribute(`data-state`, `expanded`);
    });
});
