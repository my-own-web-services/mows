import { useEffect, useRef } from "react";
import { useMows } from "./MowsContext";
import type { Action, ContextActionProvider } from "./ActionManager";

/**
 * Register a target-scoped contextual-action provider for the lifetime of the
 * calling component.
 *
 * Pair this with a `data-context-actions="<id>"` attribute on the element(s)
 * that should contribute these actions. When a context menu opens on (or
 * inside) such an element, MOWS walks up the DOM, finds the matching id, and
 * calls `provider(element)` to obtain fresh `Action`s — which lead the menu,
 * ahead of any static `data-actionscope` actions.
 *
 * Example:
 * ```tsx
 * useContextActions("customer-row", (el) => {
 *   const id = Number(el.getAttribute("data-customer-id"));
 *   return [pinAction(id)];
 * });
 * // ...
 * <li data-context-actions="customer-row" data-customer-id={c.id}>…</li>
 * ```
 *
 * The provider is always called through a ref, so the manager invokes the
 * LATEST closure on every menu open — state captured in the closure stays
 * current without re-registering, and the caller need not memoize `provider`.
 * The registration itself is stable (keyed on `id`) and torn down on unmount.
 *
 * @param id           Matches the `data-context-actions` attribute value.
 * @param provider     Builds the actions for a given contributing element.
 *                     Must be pure + cheap (runs synchronously per menu open).
 */
export const useContextActions = (id: string, provider: ContextActionProvider): void => {
    const { actionManager } = useMows();

    // Keep the latest provider in a ref so the stable registration below always
    // delegates to the freshest closure (current props/state), without a
    // re-register churn each render.
    const providerRef = useRef(provider);
    providerRef.current = provider;

    useEffect(() => {
        const stable: ContextActionProvider = (target): Action[] => providerRef.current(target);
        const unregister = actionManager.registerContextActionProvider(id, stable);
        return unregister;
    }, [id, actionManager]);
};
