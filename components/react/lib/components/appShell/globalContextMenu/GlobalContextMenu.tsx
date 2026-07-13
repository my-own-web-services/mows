import ActionComponent from "@/components/actions/actionDisplay/ActionDisplay";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger
} from "@/components/ui/dropdown-menu";
import { log } from "@/lib/logging";
import {
    Action,
    ActionVisibility,
    resolveAction,
    type ResolvedAction
} from "@/lib/mowsContext/ActionManager";
import { MowsContext } from "@/lib/mowsContext/MowsContext";
import { primeModifierStateFromEvent, useModifierState } from "@/lib/mowsContext/ModifierState";
import { cn } from "@/lib/utils";
import { DropdownMenuTrigger } from "@radix-ui/react-dropdown-menu";
import {
    PureComponent,
    useContext,
    type CSSProperties,
    type MouseEvent as ReactMouseEvent
} from "react";

interface GlobalContextMenuProps {
    readonly className?: string;
    readonly style?: CSSProperties;
}

interface GlobalContextMenuState {
    readonly open: boolean;
    readonly actions?: Action[];
    readonly position?: { x: number; y: number };
    /**
     * The element the user actually right-clicked on. Captured at
     * `contextmenu` time and passed through `dispatchAction` so action
     * handlers can read `data-*` off the *right-click target*, not the
     * dropdown menu item the user later clicked.
     */
    readonly contextTarget?: HTMLElement | null;
}

/**
 * Single recursive renderer for one entry in the global context menu.
 *
 * Subscribes to the live modifier mask so visible labels / icons / disabled
 * state morph instantly while Shift, Alt, Ctrl or Meta are held. The
 * *executed* behaviour is re-resolved from the click event itself, so a
 * Shift-down → Shift-up race can never silently invoke a destructive
 * variant.
 */
const ContextMenuActionItem = ({
    action,
    staticResolved,
    contextTarget,
    onDispatched
}: {
    action: Action;
    /**
     * Pre-resolved snapshot to render as-is instead of re-resolving `action`
     * against the live modifier mask. Used for submenu children whose Action
     * is not registered in the manager: we still have the resolved snapshot
     * the parent produced, but no live handler to re-resolve against, so the
     * `action` here is only a bare `new Action({ id, category })` carrier for
     * `<ActionComponent>`. When absent, `action` is a real registered Action
     * and gets re-resolved live so modifier variants morph the row.
     */
    staticResolved?: ResolvedAction;
    contextTarget?: HTMLElement | null;
    onDispatched: () => void;
}) => {
    const mods = useModifierState();
    const ctx = useContext(MowsContext);
    const resolved: ResolvedAction = staticResolved ?? resolveAction(action, mods);

    if (resolved.visibility === ActionVisibility.Hidden) return null;
    const disabled = resolved.visibility === ActionVisibility.Disabled;

    const dispatch = (event: ReactMouseEvent<HTMLElement>) => {
        // Forward the original right-click target so action handlers can
        // read `data-*` off the row that opened this menu, not the menu
        // item the user just clicked.
        ctx?.actionManager.dispatchAction(action.id, event.nativeEvent, contextTarget);
        onDispatched();
    };

    if (resolved.children.length > 0) {
        return (
            <DropdownMenuSub>
                <DropdownMenuSubTrigger
                    className={`cursor-pointer`}
                    disabled={disabled}
                >
                    <ActionComponent action={action} resolved={resolved} />
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                    {resolved.children.map((child) => {
                        const registered = ctx?.actionManager.getAction(child.id);
                        return registered ? (
                            <ContextMenuActionItem
                                key={child.id}
                                action={registered}
                                contextTarget={contextTarget}
                                onDispatched={onDispatched}
                            />
                        ) : (
                            // Children resolver returned an Action that isn't
                            // registered globally. We only have the resolved
                            // snapshot the parent produced, so render it
                            // directly: a bare, real `Action` carries the id +
                            // category for `<ActionComponent>` (which calls
                            // `action.getState()`), and `staticResolved`
                            // supplies the label / icon / visibility. Casting a
                            // plain object to `Action` here would crash on the
                            // first `getCurrentHandler()` / `getState()` call.
                            <ContextMenuActionItem
                                key={child.id}
                                action={
                                    new Action({ id: child.id, category: child.category })
                                }
                                staticResolved={child}
                                contextTarget={contextTarget}
                                onDispatched={onDispatched}
                            />
                        );
                    })}
                </DropdownMenuSubContent>
            </DropdownMenuSub>
        );
    }

    return (
        <DropdownMenuItem
            className={`cursor-pointer`}
            disabled={disabled}
            onClick={dispatch}
            onContextMenu={(event) => {
                // Right-click inside our menu behaves like a left-click:
                // dispatch and swallow the browser's native menu + the
                // document-level handler that would otherwise tear ours down.
                event.preventDefault();
                event.stopPropagation();
                if (disabled) return;
                dispatch(event);
            }}
        >
            <ActionComponent action={action} resolved={resolved} />
        </DropdownMenuItem>
    );
};

export default class GlobalContextMenu extends PureComponent<
    GlobalContextMenuProps,
    GlobalContextMenuState
> {
    static contextType = MowsContext;
    declare context: React.ContextType<typeof MowsContext>;

    /**
     * The element that held focus when the context menu opened. Restored on
     * close via `onCloseAutoFocus` so the keyboard user does not lose their
     * place when Radix tries to return focus to the now-unmounted trigger span.
     */
    private focusedElementBeforeOpen: Element | null = null;

    constructor(props: GlobalContextMenuProps) {
        super(props);
        this.state = {
            open: false
        };
    }

    componentDidMount = () => {
        // `mousedown` precedes `contextmenu`. A shift+right-click would
        // otherwise extend the text selection before the contextmenu
        // handler gets a chance to call preventDefault — see `handleMouseDown`.
        document.addEventListener(`mousedown`, this.handleMouseDown, { capture: true });
        document.addEventListener(`contextmenu`, this.handleContextMenu);
    };

    componentWillUnmount = () => {
        document.removeEventListener(`mousedown`, this.handleMouseDown, {
            capture: true
        } as EventListenerOptions);
        document.removeEventListener(`contextmenu`, this.handleContextMenu);
    };

    /**
     * Suppress the browser's default "extend selection to caret" behaviour
     * for shift+right-click inside an action-scoped region. The native
     * range extension happens during mousedown — by the time the
     * contextmenu event fires we'd already be left with a stale text
     * selection. Limiting the suppression to button === 2 with shift held
     * inside a `[data-actionscope]` keeps it minimally invasive: normal
     * left-clicks and right-clicks outside our menus are untouched.
     */
    handleMouseDown = (event: MouseEvent) => {
        if (event.button !== 2 || !event.shiftKey) return;
        const target = event.target as HTMLElement | null;
        if (!target?.closest?.(`[data-actionscope]`)) return;
        event.preventDefault();
    };

    handleContextMenu = (event: MouseEvent) => {
        const scope = (event.target as HTMLElement | null)
            ?.closest?.(`[data-actionscope]`)
            ?.getAttribute(`data-actionscope`);

        log.debug(`Context menu element:`, scope);

        if (!scope) {
            if (this.state.open) this.setState({ open: false, actions: [] });
            return;
        }

        const actions = this.context?.actionManager.getActionsByHandlerScope(scope);
        if (!actions?.length) {
            if (this.state.open) this.setState({ open: false, actions: [] });
            return;
        }

        // Seed the modifier store from the click before opening the menu.
        // Without this, a Shift that was held *before* the user right-clicked
        // would not register until they released and re-pressed Shift — our
        // global keydown listeners only attach after the first subscriber
        // mounts, which is when the menu opens.
        primeModifierStateFromEvent(event);

        // Only suppress the native context menu when we will actually show ours,
        // and use viewport coordinates so the menu opens exactly under the cursor
        // regardless of scroll or positioned ancestors.
        event.preventDefault();

        // Save the currently focused element so focus can be restored when the
        // menu closes — Radix returns focus to the trigger, but the trigger is
        // a non-focusable zero-size span that unmounts on close, causing focus
        // to fall to <body> and lose the keyboard user's position.
        this.focusedElementBeforeOpen = document.activeElement;

        // Keyboard-triggered context menu events (Menu key / Shift+F10) report
        // button=0 with clientX/clientY at the viewport origin in most browsers,
        // which is far from the element the user activated. Anchor the menu to
        // the bottom-left of the target element instead.
        const isKeyboardTriggered = event.button !== 2;
        const position = isKeyboardTriggered
            ? (() => {
                const rect = (event.target as HTMLElement).getBoundingClientRect();
                return { x: rect.left, y: rect.bottom };
            })()
            : { x: event.clientX, y: event.clientY };

        this.setState({
            open: true,
            actions,
            position,
            contextTarget: event.target as HTMLElement | null
        });
    };

    close = () => this.setState({ open: false });

    render = () => (
        <div
            style={{
                ...this.props.style,
                top: this.state.position?.y ?? 0,
                left: this.state.position?.x ?? 0
            }}
            className={cn(`ContextMenu fixed h-0 w-0`, this.props.className)}
        >
            <DropdownMenu
                modal={false}
                open={this.state.open}
                onOpenChange={(open) => {
                    this.setState({ open });
                }}
            >
                {this.state.open && (
                    <DropdownMenuTrigger asChild>
                        <span aria-hidden className={`block h-0 w-0`} />
                    </DropdownMenuTrigger>
                )}
                <DropdownMenuContent
                    align={`start`}
                    side={`bottom`}
                    sideOffset={0}
                    avoidCollisions={false}
                    // Strip all open/close animations so the menu appears
                    // pinned exactly at the cursor with no slide/fade offset.
                    // Note: `!` must come AFTER the variant in Tailwind v4
                    // (`data-[state=open]:!animate-none`), so only the three
                    // unconditional overrides below actually compile.
                    className={`!animate-none !duration-0 !transition-none`}
                    onCloseAutoFocus={(e) => {
                        // Radix tries to return focus to the trigger span, but
                        // the span is aria-hidden, non-focusable, and unmounts
                        // on close — focus would fall to <body>. Prevent that
                        // and restore focus to the element that was active when
                        // the menu opened so the keyboard user keeps their place.
                        e.preventDefault();
                        if (this.focusedElementBeforeOpen instanceof HTMLElement) {
                            this.focusedElementBeforeOpen.focus();
                        }
                    }}
                >
                    {this.state.actions?.map((action) => (
                        <ContextMenuActionItem
                            key={action.id}
                            action={action}
                            contextTarget={this.state.contextTarget}
                            onDispatched={this.close}
                        />
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
