// compass: variance-authority.reach

/**
 * `@variance-authority/sense/mutators` — the methods that change an array, a
 * `Map` or a `Set` in place, by the collection they are called on. The native
 * reader takes them from the same file, `mutators.json`. This module loads
 * no addon, so code that runs in a page can import it.
 */

import names from '../native/instrument/src/mutators.json' with { type: 'json' };

/** The methods of an array that change its length, or move or replace its elements. */
export const ARRAY_MUTATORS: readonly string[] = [...names.length, ...names.order];
/** The methods of a `Map` that add, replace or remove an entry. */
export const MAP_MUTATORS: readonly string[] = names.map;
/** The methods of a `Set` that add or remove a member. */
export const SET_MUTATORS: readonly string[] = names.set;
