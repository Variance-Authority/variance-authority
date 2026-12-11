import { describe, expect, it } from 'vitest';
import type { ProcessRow } from '../process-table.js';
import { descendants } from './supervised.js';

const at = (of: number, since: string, group = of): ProcessRow => ({ of, group, since });

describe('descendants', () => {
  it('finds every process under the program, whatever its group, and one kept that was handed to another parent with what it started', () => {
    const all = new Map([
      [10, at(1, 'a')],
      [11, at(10, 'b', 10)],
      [12, at(11, 'c', 12)],
      [20, at(1, 'd')],
      [21, at(20, 'e')],
      [30, at(1, 'f')],
    ]);

    expect(descendants(all, 10, new Map([[20, 'd']]))).toEqual(new Map([[11, 'b'], [12, 'c'], [20, 'd'], [21, 'e']]));
  });

  it('leaves a kept number that now runs a process started at another time, and what that one started', () => {
    const all = new Map([
      [10, at(1, 'a')],
      [20, at(1, 'later')],
      [21, at(20, 'e')],
    ]);

    expect(descendants(all, 10, new Map([[20, 'd']]))).toEqual(new Map());
  });

  it('grows from what was kept alone once the program has ended, whose number may be another\'s', () => {
    const all = new Map([
      [10, at(1, 'other')],
      [11, at(10, 'b')],
      [20, at(1, 'd')],
    ]);

    expect(descendants(all, undefined, new Map([[20, 'd']]))).toEqual(new Map([[20, 'd']]));
  });
});
