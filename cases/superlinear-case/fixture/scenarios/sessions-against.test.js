import { expect, test } from 'vitest';
import { sessionsAgainst } from '../ours/sessions-against.js';
// One file of n functions, every one recorded and every one run by the session.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const rows = Array.from({ length: n }, (_, at) => ({ kind: 'function', name: `f${at}`, digest: 'd', offset: at * 20 }));
    const text = rows.map((row) => `function ${row.name}() {}\n`).join('');
    const read = sessionsAgainst(text, rows, { blocks: rows }, rows);
    expect(read.functions).toHaveLength(n);
  });
}
