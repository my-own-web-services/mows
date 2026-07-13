/**
 * Motion / animation preference helpers shared across components.
 *
 * `prefersReducedMotion` reads the `(prefers-reduced-motion: reduce)` media
 * query so callers can downgrade scripted animations (smooth scrolling,
 * transitions driven from JS) to an instant, static fallback. Respecting this
 * user preference is a hard requirement (project web-design rule 9). The guard
 * returns `false` on the server and in environments without `matchMedia`, so a
 * missing platform API never throws — it just means "animate" (the default).
 */
export const prefersReducedMotion = (): boolean => {
    if (typeof window === `undefined` || typeof window.matchMedia !== `function`) {
        return false;
    }
    return window.matchMedia(`(prefers-reduced-motion: reduce)`).matches;
};

/**
 * Convenience: the `ScrollBehavior` a scripted scroll should use given the
 * current motion preference — `auto` (instant) when the user asked for reduced
 * motion, `smooth` otherwise.
 */
export const scrollBehaviorForMotionPreference = (): ScrollBehavior =>
    prefersReducedMotion() ? `auto` : `smooth`;
