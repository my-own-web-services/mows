/**
 * The single place in this package that touches `localStorage` /
 * `sessionStorage`. Every other module goes through these helpers; an ESLint
 * `no-restricted-globals` / `no-restricted-properties` rule (eslint.config.js)
 * keeps it that way.
 *
 * Why a wrapper: reading the `window.localStorage` / `window.sessionStorage`
 * GETTER itself can throw. Chromium throws `SecurityError: Access is denied
 * for this document.` when the user blocks site data (cookies blocked for the
 * site, or globally), in sandboxed iframes without `allow-same-origin` and on
 * other opaque origins; Firefox returns `null` instead when
 * `dom.storage.enabled` is off. Even `typeof localStorage` invokes that getter,
 * so the old `typeof localStorage !== "undefined" ? … : …` guards threw too —
 * and because some of them ran at module evaluation or in the
 * `MowsProvider` constructor, the whole provider tree rendered nothing.
 *
 * Unavailable storage is an environment condition, not an error: callers get
 * `undefined` (or a {@link MemoryStorage}) and keep working with
 * session-scoped, in-memory persistence. Nothing here logs.
 */

export type WebStorageKind = `localStorage` | `sessionStorage`;

/** Subset of the DOM `Storage` interface this package actually uses. */
export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/**
 * Return the browser storage area, or `undefined` when there is none or it
 * cannot be accessed. Never throws. Evaluated on every call (not cached at
 * module load) so a module import can never fail on blocked storage.
 */
export const getWebStorage = (kind: WebStorageKind): Storage | undefined => {
    // No `window` means SSR / a worker: there is no page storage to use. The
    // check also keeps Node (>= 25) from printing its "localStorage is not
    // available because --localstorage-file was not provided" warning, which
    // reading `globalThis.localStorage` there triggers (measured, Node 26.13).
    if (typeof window === `undefined`) return undefined;
    try {
        const storage = window[kind] as Storage | null | undefined;
        return storage ?? undefined;
    } catch {
        return undefined;
    }
};

/** `getItem` that returns `null` when storage is unavailable or throws. */
export const readStorageItem = (kind: WebStorageKind, key: string): string | null => {
    const storage = getWebStorage(kind);
    if (!storage) return null;
    try {
        return storage.getItem(key);
    } catch {
        return null;
    }
};

/**
 * `setItem` that never throws. Returns `true` when the value was stored,
 * `false` when storage is unavailable or rejected the write (quota, blocked).
 * Use it only where losing the write is acceptable; callers that must react
 * to a quota error call `setItem` on {@link getWebStorage}'s result directly.
 */
export const writeStorageItem = (kind: WebStorageKind, key: string, value: string): boolean => {
    const storage = getWebStorage(kind);
    if (!storage) return false;
    try {
        storage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
};

/** `removeItem` that never throws. */
export const removeStorageItem = (kind: WebStorageKind, key: string): void => {
    const storage = getWebStorage(kind);
    if (!storage) return;
    try {
        storage.removeItem(key);
    } catch {
        // Unavailable storage has nothing to remove.
    }
};

/**
 * In-memory stand-in with `Storage` semantics (string values, `null` for a
 * missing key). Used as the fallback when the browser storage is unavailable,
 * so a write followed by a read still round-trips for the rest of the page
 * session.
 */
export class MemoryStorage implements StorageLike {
    private readonly items = new Map<string, string>();

    getItem = (key: string): string | null => this.items.get(key) ?? null;

    setItem = (key: string, value: string): void => {
        this.items.set(key, String(value));
    };

    removeItem = (key: string): void => {
        this.items.delete(key);
    };
}

/** The browser storage area, or a fresh {@link MemoryStorage} when it is unavailable. */
export const getWebStorageOrMemory = (kind: WebStorageKind): StorageLike =>
    getWebStorage(kind) ?? new MemoryStorage();
