/** Which of a parsed file's exports hand out a value. */
// compass: variance-authority.reach.relations

import type { Export, Read } from './read.js';

/**
 * The exports of `read` that hand out a value, an `export *` among them. A
 * name declared only as a type is none, however its export is written.
 */
export function valueExports(read: Pick<Read, 'exports' | 'symbols'>): readonly Export[] {
  const types = new Set((read.symbols ?? []).filter(({ kind }) => kind === 'interface' || kind === 'type').map(({ name }) => name));
  return (read.exports ?? []).filter(({ type, local }) => !type && (local === undefined || !types.has(local)));
}
