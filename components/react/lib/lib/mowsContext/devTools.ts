/**
 * Developer-tools registration types.
 *
 * Apps register tasks + API tests via the `devTools` prop on
 * `<MowsProvider>`; the built-in `<DevToolsPanel>` (mounted by
 * `<ModalHandler>` under `CoreModalTypes.devTools`) reads the config from
 * context and renders one runnable row per entry with a Run button and a
 * live status badge.
 *
 * Kept in its own module (like `appSettings.ts`) so both `MowsContext` and
 * `DevToolsPanel` can import the types without a circular dependency.
 */

/**
 * A single developer-facing runnable — a task or an API test.
 *
 * `name` and `description` are developer-facing strings and are
 * deliberately NOT run through the `Translation` system: like action ids,
 * they are authored by the app developer for the app's own debugging
 * surface, not localized user-facing copy. Translating them would force
 * every app to register locale bundles for internal tooling.
 */
export interface DevToolsRunnable {
    /** Stable id, unique within its list. Used as the React key. */
    readonly id: string;
    /** Developer-facing label. NOT translated (see the interface note). */
    readonly name: string;
    /** Optional developer-facing detail line. NOT translated. */
    readonly description?: string;
    /**
     * Runs the task/test. May be sync or async; a rejected promise or a
     * thrown error surfaces as the `error` status with its message shown
     * inline. The panel never lets a rejection escape as an unhandled
     * rejection.
     */
    readonly run: () => void | Promise<void>;
}

/**
 * Developer-tools configuration passed to `<MowsProvider devTools={…}>`.
 * Both sections are optional; an omitted / empty section renders an empty
 * state that explains how to register entries.
 */
export interface DevToolsConfig {
    /** Development tasks (seed data, cache resets, feature-flag toggles, …). */
    readonly tasks?: readonly DevToolsRunnable[];
    /** API integration tests (endpoint smoke tests, auth round-trips, …). */
    readonly apiTests?: readonly DevToolsRunnable[];
}
