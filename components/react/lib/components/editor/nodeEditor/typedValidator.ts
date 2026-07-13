import type { Connection } from "@xyflow/react";
import { portRegistryKey, type PortRegistryRef } from "./PortRegistry";
import type { PortType } from "./types";

/**
 * The connection shape React Flow actually hands to `isValidConnection`.
 *
 * React Flow's own `Connection` type declares `source`/`target` as non-null
 * and the handles as `string | null`, but mid-drag every field can still be
 * absent, and an `Edge` reused as a validation input leaves the handles
 * `undefined`. Modelling all four as nullable/optional keeps this a genuine
 * supertype of `Edge | Connection`, so the returned validator satisfies
 * React Flow's `IsValidConnection<Edge>` prop.
 */
export interface TypedConnection {
    readonly source: string | null;
    readonly target: string | null;
    readonly sourceHandle?: string | null;
    readonly targetHandle?: string | null;
}

/**
 * Strict-equality port-type validator.
 *
 * - If either side is registered as a `TypedHandle`, both sides must be
 *   registered and their `portType`s must be strictly equal.
 * - If neither side is registered, the connection is allowed (the caller
 *   opted out of typing for those handles).
 * - An optional `extra` predicate runs only after port-type checks pass.
 *
 * Any `null` field on the connection (a not-yet-completed drag) rejects.
 */
export const buildTypedValidator = (
    registry: PortRegistryRef,
    extra?: (connection: Connection) => boolean
) => (connection: TypedConnection): boolean => {
    const { source, target, sourceHandle, targetHandle } = connection;
    if (
        source == null ||
        target == null ||
        sourceHandle == null ||
        targetHandle == null
    ) {
        return false;
    }
    const sourceType: PortType | undefined = registry.current.get(
        portRegistryKey(source, sourceHandle)
    );
    const targetType: PortType | undefined = registry.current.get(
        portRegistryKey(target, targetHandle)
    );
    const eitherTyped = sourceType !== undefined || targetType !== undefined;
    if (eitherTyped) {
        if (sourceType === undefined || targetType === undefined) return false;
        if (sourceType !== targetType) return false;
    }
    // All four fields are now narrowed to non-null strings, so this is a
    // fully-formed React Flow `Connection` for the caller's extra predicate.
    return extra ? extra({ source, target, sourceHandle, targetHandle }) : true;
};
