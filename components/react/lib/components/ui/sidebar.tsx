import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { PanelLeft } from "lucide-react"

import { useIsMobile } from "@/hooks/useIsMobile"
import { MowsContext } from "@/lib/mowsContext/MowsContext"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

// Cookie name suffixes. The full cookie name is prefixed with the app's
// `storagePrefix` (from MowsContext) so two MOWS apps served from one origin —
// or the docs site and an app — don't clobber each other's sidebar state.
// Falls back to a bare suffix when rendered provider-free (e.g. unit tests).
const SIDEBAR_STATE_COOKIE_SUFFIX = `sidebar_state`
const SIDEBAR_WIDTH_COOKIE_SUFFIX = `sidebar_width`
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7

const cookieName = (storagePrefix: string, suffix: string): string =>
  storagePrefix ? `${storagePrefix}_${suffix}` : suffix
const SIDEBAR_WIDTH = `16rem`
const SIDEBAR_WIDTH_DEFAULT_PX = 256
const SIDEBAR_WIDTH_MIN_PX = 192
const SIDEBAR_WIDTH_MAX_PX = 640
const SIDEBAR_WIDTH_MOBILE = `18rem`
const SIDEBAR_WIDTH_ICON = `3rem`
const SIDEBAR_KEYBOARD_SHORTCUT = `b`
// Pixels per arrow-key press when resizing the sidebar via the keyboard.
const RESIZE_KEYBOARD_STEP = 16

// `appearance` controls how menu items are framed:
//  - `default`: the classic shadcn look — each group is padded (`p-2`) and the
//    active item is a rounded inset "pill". This reads well with a generous
//    `--radius`.
//  - `flush`: the group loses its horizontal padding and menu buttons drop
//    their corner radius, so the active item is a full-bleed selection bar that
//    sits flush with the sidebar edges. This is the right choice for themes
//    with a small `--radius`, where an inset pill would look like an awkward
//    near-rectangle rather than an intentional pill.
type SidebarAppearance = `default` | `flush`

interface SidebarContextProps {
  state: `expanded` | `collapsed`
  open: boolean
  setOpen: (open: boolean) => void
  openMobile: boolean
  setOpenMobile: (open: boolean) => void
  isMobile: boolean
  toggleSidebar: () => void
  resizable: boolean
  appearance: SidebarAppearance
  widthPx: number
  setWidthPx: (px: number) => void
  /**
   * Live-preview the width during a drag WITHOUT touching React state or the
   * cookie: writes `--sidebar-width` straight to the wrapper element via a
   * ref. This keeps a pointermove-frequency drag off the React render path —
   * otherwise every 1px would invalidate `SidebarContext` and re-render the
   * whole menu tree, plus serialize a cookie, on each event. Returns the
   * clamped px so the caller (keyboard/double-click paths, which DO commit)
   * can stay in sync. Commit the final value with `setWidthPx` on pointerup.
   */
  previewWidthPx: (px: number) => number
  minWidthPx: number
  maxWidthPx: number
  defaultWidthPx: number
}

const SidebarContext = React.createContext<SidebarContextProps | null>(null)

const useSidebar = (): SidebarContextProps => {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error(`useSidebar must be used within a SidebarProvider.`)
  }

  return context
}

// Screen-reader-facing sidebar strings resolved from the optional Mows
// translation context, with English fallbacks so the primitive still works
// provider-free (e.g. unit tests).
const useSidebarStrings = () => {
  const mows = React.useContext(MowsContext)
  const ui = mows?.t?.ui
  return {
    toggleSidebar: ui?.toggleSidebar ?? `Toggle Sidebar`,
    sidebarTitle: ui?.sidebarTitle ?? `Sidebar`,
    sidebarDescription: ui?.sidebarDescription ?? `Displays the mobile sidebar.`,
    dragToResize: ui?.dragToResize ?? `Drag or use arrow keys to resize · double-click to reset`,
  }
}

// Resolve the app's `storagePrefix` from the optional Mows context so cookie
// keys are namespaced per app. Empty string when rendered provider-free.
const useStoragePrefix = (): string => {
  const mows = React.useContext(MowsContext)
  return mows?.storagePrefix ?? ``
}

// True when the event target is a text-editing surface where a Ctrl/Cmd+B
// keystroke should be left to the editor (bold) rather than toggling the
// sidebar: native inputs/textareas, any `contenteditable` host (covers
// Monaco / CodeMirror / rich-text editors), or an element that opts out via
// `role="textbox"`.
const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === `INPUT` || tag === `TEXTAREA` || tag === `SELECT`) return true
  if (target.isContentEditable) return true
  if (target.closest(`[contenteditable="true"], [role="textbox"]`) !== null) {
    return true
  }
  return false
}

const readWidthCookie = (storagePrefix: string): number | null => {
  if (typeof document === `undefined`) return null
  const match = document.cookie.match(
    new RegExp(
      `(?:^|; )${cookieName(storagePrefix, SIDEBAR_WIDTH_COOKIE_SUFFIX)}=(\\d+)`
    )
  )
  return match ? Number(match[1]) : null
}

const readStateCookie = (storagePrefix: string): boolean | null => {
  if (typeof document === `undefined`) return null
  const match = document.cookie.match(
    new RegExp(
      `(?:^|; )${cookieName(storagePrefix, SIDEBAR_STATE_COOKIE_SUFFIX)}=(true|false)`
    )
  )
  return match ? match[1] === `true` : null
}

const SidebarProvider = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`> & {
    defaultOpen?: boolean
    open?: boolean
    onOpenChange?: (open: boolean) => void
    resizable?: boolean
    appearance?: SidebarAppearance
    defaultWidthPx?: number
    minWidthPx?: number
    maxWidthPx?: number
  }
>(
  (
    {
      defaultOpen = true,
      open: openProp,
      onOpenChange: setOpenProp,
      // Sidebars are resizable by default across all MOWS apps — the drag
      // handle on the trailing edge lets the user pick a comfortable width,
      // persisted per app. Opt out with `resizable={false}` for a fixed-width
      // sidebar (e.g. a purely icon-driven rail).
      resizable = true,
      appearance = `default`,
      defaultWidthPx = SIDEBAR_WIDTH_DEFAULT_PX,
      minWidthPx = SIDEBAR_WIDTH_MIN_PX,
      maxWidthPx = SIDEBAR_WIDTH_MAX_PX,
      className,
      style,
      children,
      ...props
    },
    ref
  ) => {
    const isMobile = useIsMobile()
    const storagePrefix = useStoragePrefix()
    const [openMobile, setOpenMobile] = React.useState(false)

    // The wrapper element that carries the `--sidebar-width` CSS variable.
    // Held in a ref so a drag can update the width imperatively (see
    // `previewWidthPx`) without going through React state.
    const wrapperRef = React.useRef<HTMLDivElement | null>(null)
    const setWrapperRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        wrapperRef.current = node
        if (typeof ref === `function`) {
          ref(node)
        } else if (ref) {
          ref.current = node
        }
      },
      [ref]
    )

    const clampWidth = React.useCallback(
      (px: number) => Math.max(minWidthPx, Math.min(maxWidthPx, px)),
      [minWidthPx, maxWidthPx]
    )

    const [widthPx, _setWidthPx] = React.useState<number>(() => {
      const stored = readWidthCookie(storagePrefix)
      return Math.max(
        minWidthPx,
        Math.min(maxWidthPx, stored ?? defaultWidthPx)
      )
    })

    const setWidthPx = React.useCallback(
      (px: number) => {
        const next = clampWidth(px)
        _setWidthPx(next)
        // Keep the imperative CSS var in sync so a subsequent drag reads the
        // committed value even before React flushes the state update.
        wrapperRef.current?.style.setProperty(`--sidebar-width`, `${next}px`)
        document.cookie = `${cookieName(storagePrefix, SIDEBAR_WIDTH_COOKIE_SUFFIX)}=${next}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
      },
      [clampWidth, storagePrefix]
    )

    // Imperative, state-free width update for the hot drag path. Writes the
    // clamped value straight to the wrapper's `--sidebar-width` variable so the
    // sidebar tracks the cursor at pointermove frequency without re-rendering
    // any `useSidebar()` consumer. The final value is committed to React state
    // + cookie once on pointerup via `setWidthPx`.
    const previewWidthPx = React.useCallback(
      (px: number) => {
        const next = clampWidth(px)
        wrapperRef.current?.style.setProperty(`--sidebar-width`, `${next}px`)
        return next
      },
      [clampWidth]
    )

    // Re-clamp persisted width if min/max bounds change.
    React.useEffect(() => {
      _setWidthPx((current) => clampWidth(current))
    }, [clampWidth])

    // This is the internal state of the sidebar.
    // We use openProp and setOpenProp for control from outside the component.
    // Initialize lazily from the persisted cookie (falling back to the prop)
    // so the collapsed/expanded state actually survives a reload — this is a
    // Vite SPA, so nothing else reads the cookie the way a Next.js server
    // component would.
    const [_open, _setOpen] = React.useState<boolean>(
      () => readStateCookie(storagePrefix) ?? defaultOpen
    )
    const open = openProp ?? _open
    const setOpen = React.useCallback(
      (value: boolean | ((value: boolean) => boolean)) => {
        const openState = typeof value === `function` ? value(open) : value
        if (setOpenProp) {
          setOpenProp(openState)
        } else {
          _setOpen(openState)
        }

        // This sets the cookie to keep the sidebar state.
        document.cookie = `${cookieName(storagePrefix, SIDEBAR_STATE_COOKIE_SUFFIX)}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
      },
      [setOpenProp, open, storagePrefix]
    )

    // Helper to toggle the sidebar.
    const toggleSidebar = React.useCallback(() => {
      return isMobile
        ? setOpenMobile((open) => !open)
        : setOpen((open) => !open)
    }, [isMobile, setOpen, setOpenMobile])

    // Adds a keyboard shortcut to toggle the sidebar.
    React.useEffect(() => {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (
          event.key === SIDEBAR_KEYBOARD_SHORTCUT &&
          (event.metaKey || event.ctrlKey)
        ) {
          // Don't hijack Ctrl/Cmd+B while the user is typing in an editable
          // surface (input, textarea, contenteditable, or an embedded editor
          // like Monaco/CodeMirror) — there it means "bold", not "toggle
          // sidebar". Swallowing it would break the editor's own shortcut.
          if (isEditableTarget(event.target)) {
            return
          }
          event.preventDefault()
          toggleSidebar()
        }
      }

      window.addEventListener(`keydown`, handleKeyDown)
      return () => window.removeEventListener(`keydown`, handleKeyDown)
    }, [toggleSidebar])

    // We add a state so that we can do data-state="expanded" or "collapsed".
    // This makes it easier to style the sidebar with Tailwind classes.
    const state = open ? `expanded` : `collapsed`

    const contextValue = React.useMemo<SidebarContextProps>(
      () => ({
        state,
        open,
        setOpen,
        isMobile,
        openMobile,
        setOpenMobile,
        toggleSidebar,
        resizable,
        appearance,
        widthPx,
        setWidthPx,
        previewWidthPx,
        minWidthPx,
        maxWidthPx,
        defaultWidthPx,
      }),
      [
        state,
        open,
        setOpen,
        isMobile,
        openMobile,
        setOpenMobile,
        toggleSidebar,
        resizable,
        appearance,
        widthPx,
        setWidthPx,
        previewWidthPx,
        minWidthPx,
        maxWidthPx,
        defaultWidthPx,
      ]
    )

    return (
      <SidebarContext.Provider value={contextValue}>
        <TooltipProvider delayDuration={0}>
          <div
            style={
              {
                "--sidebar-width": resizable ? `${widthPx}px` : SIDEBAR_WIDTH,
                "--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
                ...style,
              } as React.CSSProperties
            }
            className={cn(
              `group/sidebar-wrapper flex min-h-svh w-full has-[[data-variant=inset]]:bg-sidebar`,
              className
            )}
            ref={setWrapperRef}
            {...props}
          >
            {children}
          </div>
        </TooltipProvider>
      </SidebarContext.Provider>
    )
  }
)
SidebarProvider.displayName = `SidebarProvider`

const Sidebar = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`> & {
    side?: `left` | `right`
    variant?: `sidebar` | `floating` | `inset`
    collapsible?: `offcanvas` | `icon` | `none`
  }
>(
  (
    {
      side = `left`,
      variant = `sidebar`,
      collapsible = `offcanvas`,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const {
      isMobile,
      state,
      openMobile,
      setOpenMobile,
      resizable,
      widthPx,
      setWidthPx,
      previewWidthPx,
      minWidthPx,
      maxWidthPx,
      defaultWidthPx,
    } = useSidebar()
    const strings = useSidebarStrings()

    // Cleanup for an in-flight drag. Stored in a ref so both `pointercancel`
    // (fired when the browser takes over a touch/pen gesture) AND an unmount
    // mid-drag tear down the window listeners and restore the page-wide
    // cursor / user-select. Without this, a cancelled or interrupted drag
    // leaked listeners across the app and left `userSelect: none` stuck until
    // reload. Declared before the early returns below so the hook order stays
    // stable across renders.
    const resizeCleanupRef = React.useRef<(() => void) | null>(null)
    React.useEffect(() => {
      return () => {
        resizeCleanupRef.current?.()
        resizeCleanupRef.current = null
      }
    }, [])

    if (collapsible === `none`) {
      return (
        <div
          className={cn(
            `flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground`,
            className
          )}
          ref={ref}
          {...props}
        >
          {children}
        </div>
      )
    }

    if (isMobile) {
      return (
        <Sheet open={openMobile} onOpenChange={setOpenMobile} {...props}>
          <SheetContent
            data-sidebar={`sidebar`}
            data-mobile={`true`}
            className={`w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden`}
            style={
              {
                "--sidebar-width": SIDEBAR_WIDTH_MOBILE,
              } as React.CSSProperties
            }
            side={side}
          >
            <SheetHeader className={`sr-only`}>
              <SheetTitle>{strings.sidebarTitle}</SheetTitle>
              <SheetDescription>{strings.sidebarDescription}</SheetDescription>
            </SheetHeader>
            <div className={`flex h-full w-full flex-col`}>{children}</div>
          </SheetContent>
        </Sheet>
      )
    }

    const handleResizePointerDown = (
      event: React.PointerEvent<HTMLDivElement>
    ) => {
      if (!resizable || isMobile) return
      if (event.button !== 0) return
      event.preventDefault()
      // A new drag supersedes any stale one still bound (defensive).
      resizeCleanupRef.current?.()
      const startX = event.clientX
      const startWidth = widthPx
      const sign = side === `left` ? 1 : -1
      const previousCursor = document.body.style.cursor
      const previousUserSelect = document.body.style.userSelect
      document.body.style.cursor = `col-resize`
      document.body.style.userSelect = `none`

      // Track the latest previewed width so we can commit it once on release.
      let latestWidth = startWidth
      const onMove = (ev: PointerEvent) => {
        // Hot path: write the CSS var imperatively (no React state / cookie),
        // so a 200-item menu tree doesn't re-render on every pointermove.
        latestWidth = previewWidthPx(startWidth + sign * (ev.clientX - startX))
      }
      const cleanup = () => {
        window.removeEventListener(`pointermove`, onMove)
        window.removeEventListener(`pointerup`, onEnd)
        window.removeEventListener(`pointercancel`, onEnd)
        document.body.style.cursor = previousCursor
        document.body.style.userSelect = previousUserSelect
        resizeCleanupRef.current = null
      }
      const onEnd = () => {
        // Commit the final width to React state + cookie exactly once.
        setWidthPx(latestWidth)
        cleanup()
      }
      // `pointercancel` is bound alongside `pointerup`: touch/pen drags can be
      // cancelled by the browser (scroll takeover, gesture nav) and only ever
      // emit `pointercancel`, never `pointerup`.
      window.addEventListener(`pointermove`, onMove)
      window.addEventListener(`pointerup`, onEnd)
      window.addEventListener(`pointercancel`, onEnd)
      resizeCleanupRef.current = cleanup
    }

    // Keyboard resize: the handle advertises the ARIA window-splitter pattern
    // (role="separator" + aria-valuemin/max/now), which REQUIRES arrow-key
    // operability. Arrows nudge by RESIZE_KEYBOARD_STEP px in the same
    // direction a drag would grow/shrink for this side; Home/End jump to the
    // configured bounds. `setWidthPx` already clamps to [min, max].
    const handleResizeKeyDown = (
      event: React.KeyboardEvent<HTMLDivElement>
    ) => {
      if (!resizable || isMobile) return
      const sign = side === `left` ? 1 : -1
      switch (event.key) {
        case `ArrowLeft`:
          event.preventDefault()
          setWidthPx(widthPx - sign * RESIZE_KEYBOARD_STEP)
          break
        case `ArrowRight`:
          event.preventDefault()
          setWidthPx(widthPx + sign * RESIZE_KEYBOARD_STEP)
          break
        case `Home`:
          event.preventDefault()
          setWidthPx(minWidthPx)
          break
        case `End`:
          event.preventDefault()
          setWidthPx(maxWidthPx)
          break
      }
    }

    const handleResizeDoubleClick = () => {
      if (!resizable || isMobile) return
      setWidthPx(defaultWidthPx)
    }

    return (
      <div
        ref={ref}
        className={`group peer hidden text-sidebar-foreground md:block`}
        data-state={state}
        data-collapsible={state === `collapsed` ? collapsible : ``}
        data-variant={variant}
        data-side={side}
        data-resizable={resizable ? `` : undefined}
      >
        {/* This is what handles the sidebar gap on desktop */}
        <div
          className={cn(
            `relative w-(--sidebar-width) bg-transparent duration-200 ease-linear`,
            // Only animate the gap's width for the collapse/expand toggle. When
            // `resizable`, every pointermove rewrites --sidebar-width, so a width
            // transition would make the main content rubber-band ~200ms behind
            // the cursor. The fixed sidebar excludes width from its transition
            // for the same reason (see the `transition-[left,right]` branch
            // below); mirror that here.
            resizable ? `` : `transition-[width]`,
            `group-data-[collapsible=offcanvas]:w-0`,
            `group-data-[side=right]:rotate-180`,
            variant === `floating` || variant === `inset`
              ? `group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)_+_theme(spacing.4))]`
              : `group-data-[collapsible=icon]:w-(--sidebar-width-icon)`
          )}
        />
        <div
          className={cn(
            `fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) duration-200 ease-linear md:flex`,
            resizable
              ? `transition-[left,right]`
              : `transition-[left,right,width]`,
            side === `left`
              ? `left-0 group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)]`
              : `right-0 group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)]`,
            // Adjust the padding for floating and inset variants.
            variant === `floating` || variant === `inset`
              ? `p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)_+_theme(spacing.4)_+2px)]`
              : `group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l`,
            className
          )}
          {...props}
        >
          <div
            data-sidebar={`sidebar`}
            className={`flex h-full w-full flex-col bg-sidebar group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:border group-data-[variant=floating]:border-sidebar-border group-data-[variant=floating]:shadow`}
          >
            {children}
          </div>
          {resizable && (
            <div
              data-sidebar={`resize-handle`}
              role={`separator`}
              aria-orientation={`vertical`}
              aria-label={strings.dragToResize}
              aria-valuemin={minWidthPx}
              aria-valuemax={maxWidthPx}
              aria-valuenow={widthPx}
              tabIndex={0}
              onPointerDown={handleResizePointerDown}
              onKeyDown={handleResizeKeyDown}
              onDoubleClick={handleResizeDoubleClick}
              title={strings.dragToResize}
              className={cn(
                // The handle sits FLUSH INSIDE the sidebar's inner edge — it
                // never straddles the edge, so nothing (hit area, highlight,
                // focus ring) overflows the scroll container. The element itself
                // is the 8px pointer/touch hit target, tucked just inside the
                // edge (`right-0` for a left sidebar, `left-0` for a right one);
                // the whole box lives within [edge-8px, edge].
                `absolute inset-y-0 z-20 w-2 cursor-col-resize`,
                // The visible 2px line hugs the sidebar edge from the inside:
                // it hover-/active-highlights via the pseudo, and — being pinned
                // to the box's edge-facing side (`after:right-0` on the left,
                // `after:left-0` on the right) with no translate — stays wholly
                // within the box. No `::before`/translate that could poke out.
                `after:absolute after:inset-y-0 after:w-[2px] after:bg-transparent after:transition-colors after:content-[''] hover:after:bg-sidebar-border active:after:bg-sidebar-border`,
                // `ring-inset` keeps the focus ring inside the box too, so even
                // the a11y focus indicator never overflows the edge.
                `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`,
                side === `left`
                  ? `right-0 after:right-0`
                  : `left-0 after:left-0`,
                `group-data-[collapsible=offcanvas]:hidden group-data-[collapsible=icon]:hidden`
              )}
            />
          )}
        </div>
      </div>
    )
  }
)
Sidebar.displayName = `Sidebar`

const SidebarTrigger = React.forwardRef<
  React.ElementRef<typeof Button>,
  React.ComponentProps<typeof Button>
>(({ className, onClick, ...props }, ref) => {
  const { toggleSidebar } = useSidebar()
  const { toggleSidebar: toggleSidebarLabel } = useSidebarStrings()

  return (
    <Button
      ref={ref}
      data-sidebar={`trigger`}
      variant={`ghost`}
      size={`icon`}
      className={cn(`h-7 w-7`, className)}
      onClick={(event) => {
        onClick?.(event)
        toggleSidebar()
      }}
      {...props}
    >
      <PanelLeft />
      <span className={`sr-only`}>{toggleSidebarLabel}</span>
    </Button>
  )
})
SidebarTrigger.displayName = `SidebarTrigger`

const SidebarRail = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<`button`>
>(({ className, ...props }, ref) => {
  const { toggleSidebar } = useSidebar()
  const { toggleSidebar: toggleSidebarLabel } = useSidebarStrings()

  return (
    <button
      ref={ref}
      data-sidebar={`rail`}
      aria-label={toggleSidebarLabel}
      tabIndex={-1}
      onClick={toggleSidebar}
      title={toggleSidebarLabel}
      className={cn(
        `absolute inset-y-0 z-20 hidden w-4 -translate-x-1/2 transition-all ease-linear after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] hover:after:bg-sidebar-border group-data-[side=left]:-right-4 group-data-[side=right]:left-0 sm:flex`,
        `[[data-side=left]_&]:cursor-w-resize [[data-side=right]_&]:cursor-e-resize`,
        `[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize`,
        `group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full group-data-[collapsible=offcanvas]:hover:bg-sidebar`,
        `[[data-side=left][data-collapsible=offcanvas]_&]:-right-2`,
        `[[data-side=right][data-collapsible=offcanvas]_&]:-left-2`,
        className
      )}
      {...props}
    />
  )
})
SidebarRail.displayName = `SidebarRail`

const SidebarInset = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`main`>
>(({ className, ...props }, ref) => {
  return (
    <main
      ref={ref}
      className={cn(
        `relative flex w-full flex-1 flex-col bg-background`,
        `md:peer-data-[variant=inset]:m-2 md:peer-data-[state=collapsed]:peer-data-[variant=inset]:ml-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-xl md:peer-data-[variant=inset]:shadow`,
        className
      )}
      {...props}
    />
  )
})
SidebarInset.displayName = `SidebarInset`

const SidebarInput = React.forwardRef<
  React.ElementRef<typeof Input>,
  React.ComponentProps<typeof Input>
>(({ className, ...props }, ref) => {
  return (
    <Input
      ref={ref}
      data-sidebar={`input`}
      className={cn(
        `h-8 w-full bg-background shadow-none focus-visible:ring-2 focus-visible:ring-sidebar-ring`,
        className
      )}
      {...props}
    />
  )
})
SidebarInput.displayName = `SidebarInput`

const SidebarHeader = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`>
>(({ className, ...props }, ref) => {
  const { appearance } = useSidebar()
  return (
    <div
      ref={ref}
      data-sidebar={`header`}
      className={cn(
        `flex flex-col gap-2 p-2`,
        // flush: drop horizontal padding so header content lines up with the
        // full-bleed menu items (the inner content keeps its own padding).
        appearance === `flush` && `px-0`,
        className
      )}
      {...props}
    />
  )
})
SidebarHeader.displayName = `SidebarHeader`

const SidebarFooter = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`>
>(({ className, ...props }, ref) => {
  const { appearance } = useSidebar()
  return (
    <div
      ref={ref}
      data-sidebar={`footer`}
      className={cn(
        `flex flex-col gap-2 p-2`,
        // flush: drop ALL padding so footer content (e.g. the PrimaryMenu /
        // account row) is a full-bleed bar — flush left/right AND flush with
        // the sidebar's bottom edge (no gap underneath). Separation from the
        // content above still comes from the group's own bottom padding.
        appearance === `flush` && `p-0`,
        className
      )}
      {...props}
    />
  )
})
SidebarFooter.displayName = `SidebarFooter`

const SidebarSeparator = React.forwardRef<
  React.ElementRef<typeof Separator>,
  React.ComponentProps<typeof Separator>
>(({ className, ...props }, ref) => {
  return (
    <Separator
      ref={ref}
      data-sidebar={`separator`}
      className={cn(`mx-2 w-auto bg-sidebar-border`, className)}
      {...props}
    />
  )
})
SidebarSeparator.displayName = `SidebarSeparator`

const SidebarContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`>
>(({ className, ...props }, ref) => {
  return (
    <div
      ref={ref}
      data-sidebar={`content`}
      className={cn(
        `flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden`,
        className
      )}
      {...props}
    />
  )
})
SidebarContent.displayName = `SidebarContent`

const SidebarGroup = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`>
>(({ className, ...props }, ref) => {
  const { appearance } = useSidebar()
  return (
    <div
      ref={ref}
      data-sidebar={`group`}
      className={cn(
        `relative flex w-full min-w-0 flex-col p-2`,
        // flush: drop horizontal padding so menu items reach the sidebar edges.
        appearance === `flush` && `px-0`,
        className
      )}
      {...props}
    />
  )
})
SidebarGroup.displayName = `SidebarGroup`

const SidebarGroupLabel = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`> & { asChild?: boolean }
>(({ className, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : `div`

  return (
    <Comp
      ref={ref}
      data-sidebar={`group-label`}
      className={cn(
        `flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground/70 outline-none ring-sidebar-ring transition-[margin,opacity] duration-200 ease-linear focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0`,
        `group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0`,
        className
      )}
      {...props}
    />
  )
})
SidebarGroupLabel.displayName = `SidebarGroupLabel`

const SidebarGroupAction = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<`button`> & { asChild?: boolean }
>(({ className, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : `button`

  return (
    <Comp
      ref={ref}
      data-sidebar={`group-action`}
      className={cn(
        `absolute right-3 top-3.5 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground outline-none ring-sidebar-ring transition-transform hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0`,
        // Increases the hit area of the button on mobile.
        `after:absolute after:-inset-2 after:md:hidden`,
        `group-data-[collapsible=icon]:hidden`,
        className
      )}
      {...props}
    />
  )
})
SidebarGroupAction.displayName = `SidebarGroupAction`

const SidebarGroupContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    data-sidebar={`group-content`}
    className={cn(`w-full text-sm`, className)}
    {...props}
  />
))
SidebarGroupContent.displayName = `SidebarGroupContent`

const SidebarMenu = React.forwardRef<
  HTMLUListElement,
  React.ComponentProps<`ul`>
>(({ className, ...props }, ref) => (
  <ul
    ref={ref}
    data-sidebar={`menu`}
    className={cn(`flex w-full min-w-0 flex-col gap-1`, className)}
    {...props}
  />
))
SidebarMenu.displayName = `SidebarMenu`

const SidebarMenuItem = React.forwardRef<
  HTMLLIElement,
  React.ComponentProps<`li`>
>(({ className, ...props }, ref) => (
  <li
    ref={ref}
    data-sidebar={`menu-item`}
    className={cn(`group/menu-item relative`, className)}
    {...props}
  />
))
SidebarMenuItem.displayName = `SidebarMenuItem`

const sidebarMenuButtonVariants = cva(
  `peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-none ring-sidebar-ring transition-[width,height,padding] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 group-has-[[data-sidebar=menu-action]]/menu-item:pr-8 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground data-[state=open]:hover:bg-sidebar-accent data-[state=open]:hover:text-sidebar-accent-foreground group-data-[collapsible=icon]:!size-8 group-data-[collapsible=icon]:!p-2 [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0`,
  {
    variants: {
      variant: {
        default: `hover:bg-sidebar-accent hover:text-sidebar-accent-foreground`,
        outline:
          `bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-accent))]`,
      },
      size: {
        default: `h-8 text-sm`,
        sm: `h-7 text-xs`,
        lg: `h-12 text-sm group-data-[collapsible=icon]:!p-0`,
      },
    },
    defaultVariants: {
      variant: `default`,
      size: `default`,
    },
  }
)

const SidebarMenuButton = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<`button`> & {
    asChild?: boolean
    isActive?: boolean
    tooltip?: string | React.ComponentProps<typeof TooltipContent>
  } & VariantProps<typeof sidebarMenuButtonVariants>
>(
  (
    {
      asChild = false,
      isActive = false,
      variant = `default`,
      size = `default`,
      tooltip,
      className,
      ...props
    },
    ref
  ) => {
    const Comp = asChild ? Slot : `button`
    const { isMobile, state, appearance } = useSidebar()

    const button = (
      <Comp
        ref={ref}
        data-sidebar={`menu-button`}
        data-size={size}
        data-active={isActive}
        className={cn(
          sidebarMenuButtonVariants({ variant, size }),
          // flush: full-bleed selection bar instead of an inset rounded pill.
          appearance === `flush` && `rounded-none`,
          className
        )}
        {...props}
      />
    )

    if (!tooltip) {
      return button
    }

    if (typeof tooltip === `string`) {
      tooltip = {
        children: tooltip,
      }
    }

    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent
          side={`right`}
          align={`center`}
          hidden={state !== `collapsed` || isMobile}
          {...tooltip}
        />
      </Tooltip>
    )
  }
)
SidebarMenuButton.displayName = `SidebarMenuButton`

const SidebarMenuAction = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<`button`> & {
    asChild?: boolean
    showOnHover?: boolean
  }
>(({ className, asChild = false, showOnHover = false, ...props }, ref) => {
  const Comp = asChild ? Slot : `button`

  return (
    <Comp
      ref={ref}
      data-sidebar={`menu-action`}
      className={cn(
        `absolute right-1 top-1.5 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground outline-none ring-sidebar-ring transition-transform hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 peer-hover/menu-button:text-sidebar-accent-foreground [&>svg]:size-4 [&>svg]:shrink-0`,
        // Increases the hit area of the button on mobile.
        `after:absolute after:-inset-2 after:md:hidden`,
        `peer-data-[size=sm]/menu-button:top-1`,
        `peer-data-[size=default]/menu-button:top-1.5`,
        `peer-data-[size=lg]/menu-button:top-2.5`,
        `group-data-[collapsible=icon]:hidden`,
        showOnHover &&
          `group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 data-[state=open]:opacity-100 peer-data-[active=true]/menu-button:text-sidebar-accent-foreground md:opacity-0`,
        className
      )}
      {...props}
    />
  )
})
SidebarMenuAction.displayName = `SidebarMenuAction`

const SidebarMenuBadge = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    data-sidebar={`menu-badge`}
    className={cn(
      `pointer-events-none absolute right-1 flex h-5 min-w-5 select-none items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums text-sidebar-foreground`,
      `peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[active=true]/menu-button:text-sidebar-accent-foreground`,
      `peer-data-[size=sm]/menu-button:top-1`,
      `peer-data-[size=default]/menu-button:top-1.5`,
      `peer-data-[size=lg]/menu-button:top-2.5`,
      `group-data-[collapsible=icon]:hidden`,
      className
    )}
    {...props}
  />
))
SidebarMenuBadge.displayName = `SidebarMenuBadge`

const SidebarMenuSkeleton = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<`div`> & {
    showIcon?: boolean
  }
>(({ className, showIcon = false, ...props }, ref) => {
  // Random width between 50 to 90%.
  const width = React.useMemo(() => {
    return `${Math.floor(Math.random() * 40) + 50}%`
  }, [])

  return (
    <div
      ref={ref}
      data-sidebar={`menu-skeleton`}
      className={cn(`flex h-8 items-center gap-2 rounded-md px-2`, className)}
      {...props}
    >
      {showIcon && (
        <Skeleton
          className={`size-4 rounded-md`}
          data-sidebar={`menu-skeleton-icon`}
        />
      )}
      <Skeleton
        className={`h-4 max-w-(--skeleton-width) flex-1`}
        data-sidebar={`menu-skeleton-text`}
        style={
          {
            "--skeleton-width": width,
          } as React.CSSProperties
        }
      />
    </div>
  )
})
SidebarMenuSkeleton.displayName = `SidebarMenuSkeleton`

const SidebarMenuSub = React.forwardRef<
  HTMLUListElement,
  React.ComponentProps<`ul`>
>(({ className, ...props }, ref) => (
  <ul
    ref={ref}
    data-sidebar={`menu-sub`}
    className={cn(
      `mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5`,
      `group-data-[collapsible=icon]:hidden`,
      className
    )}
    {...props}
  />
))
SidebarMenuSub.displayName = `SidebarMenuSub`

const SidebarMenuSubItem = React.forwardRef<
  HTMLLIElement,
  React.ComponentProps<`li`>
>(({ ...props }, ref) => <li ref={ref} {...props} />)
SidebarMenuSubItem.displayName = `SidebarMenuSubItem`

const SidebarMenuSubButton = React.forwardRef<
  HTMLAnchorElement,
  React.ComponentProps<`a`> & {
    asChild?: boolean
    size?: `sm` | `md`
    isActive?: boolean
  }
>(({ asChild = false, size = `md`, isActive, className, ...props }, ref) => {
  const Comp = asChild ? Slot : `a`
  const { appearance } = useSidebar()

  return (
    <Comp
      ref={ref}
      data-sidebar={`menu-sub-button`}
      data-size={size}
      data-active={isActive}
      className={cn(
        `flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground outline-none ring-sidebar-ring hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground`,
        `data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground`,
        size === `sm` && `text-xs`,
        size === `md` && `text-sm`,
        // flush: full-bleed selection bar instead of an inset rounded pill.
        appearance === `flush` && `rounded-none`,
        `group-data-[collapsible=icon]:hidden`,
        className
      )}
      {...props}
    />
  )
})
SidebarMenuSubButton.displayName = `SidebarMenuSubButton`

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
}
