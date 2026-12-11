// compass: variance-authority.reach
/**
 * The names and values a story's `handed` note gives, as the tap writes them: the reading `grow-values.ts` classes
 * and `grow-states.ts` calls with.
 */

import { unrendered } from '../story/rendered.js';

/** A note's next `name=`: a binding, or a path one level below it (`o.constructor`, `key[1]`). */
const NAME = /^([\p{ID_Start}$_][\p{ID_Continue}$]*(?:\.[\p{ID_Start}$_][\p{ID_Continue}$]*|\[\d+\])?)=/u;
/** The parameter or local a name or a path below it starts with: `o` of `o.constructor` and of `key[1]`. */
export const BINDING = /^[^.[]+/u;

/**
 * Each name a `handed` note gives a value, with the value as shown; nothing for a note of another kind. Given the
 * names the function binds, in the order the tap writes them, a value runs to the next of them, so a string holding a
 * quote and a `name=` starts no other parameter; without them, a value runs to the next `name=`.
 */
export function handedOf(note: string, names: readonly string[] = []): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  if (!note.startsWith('handed ')) return values;
  const pairs: [string, string][] = [];
  // After the names, only a path of one of them follows; with no names, any name may.
  const bound = (name: string): boolean => names.length === 0 || (name !== BINDING.exec(name)?.[0] && names.includes(BINDING.exec(name)?.[0] ?? ''));
  let rest = unrendered(note).slice('handed '.length);
  for (const [index, name] of names.entries()) {
    if (!rest.startsWith(`${name}=`)) break;
    const value = rest.slice(name.length + 1);
    const next = names[index + 1];
    const marker = `, ${next}=`;
    // The last binding's value runs to the first path of a binding the tap names after it.
    const found = next === undefined ? unnamed(value, bound) : value.startsWith("'") ? value.indexOf(`'${marker}`, 1) + 1 || -1 : value.indexOf(marker);
    const end = found < 0 ? value.length : found;
    pairs.push([name, value.slice(0, end)]);
    rest = value.slice(end + ', '.length);
  }
  for (let name = names.length > 0 && pairs.length < names.length ? null : NAME.exec(rest); name !== null && bound(name[1]!); name = NAME.exec(rest)) {
    const value = rest.slice(name[0].length);
    const end = unnamed(value, bound);
    pairs.push([name[1]!, value.slice(0, end)]);
    rest = value.slice(end + ', '.length);
  }
  // A note cut at the tap's length ends mid-value: its last value is not read.
  if (note.endsWith('…')) pairs.pop();
  // What reads like a name a second time is inside a value, so the first value read stands.
  for (const [name, value] of pairs) if (!values.has(name)) values.set(name, value);
  return values;
}

/**
 * Where a value no name list bounds ends: at the next `, name=` whose name `follows` accepts, and for a shown string
 * only after a quote, since the tap escapes no quote inside it.
 */
function unnamed(value: string, follows: (name: string) => boolean): number {
  const next = (at: number): boolean => {
    const name = NAME.exec(value.slice(at));
    return name !== null && follows(name[1]!);
  };
  if (value.startsWith("'")) {
    for (let at = value.indexOf("'", 1); at > 0; at = value.indexOf("'", at + 1)) {
      if (at === value.length - 1 || (value.startsWith(', ', at + 1) && next(at + 3))) return at + 1;
    }
    return value.length;
  }
  for (let at = value.indexOf(', '); at >= 0; at = value.indexOf(', ', at + 1)) if (next(at + 2)) return at;
  return value.length;
}
