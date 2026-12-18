import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CrossingSets } from './crossing-sets.js';
import { decodeExecutionIndex } from './execution-format.js';
import { encodeSetExecutionIndex } from './execution-set-format.js';
import { projectJourneyFile } from './journey-native.js';

const region = (kind: string, name: string, startLine: number, endLine: number) =>
  ({ kind, name, path: name, startLine, endLine, source: true });

/**
 * Three cases, two of them timed; `get`, `put` and `send` hold the same set of
 * cases, and `put` and `drop` the same overwritten one.
 */
function journey(): { readonly file: string; readonly bytes: Uint8Array } {
  const sets = new CrossingSets(3);
  const bytes = encodeSetExecutionIndex({
    tests: [
      { id: 'a > a', file: 'test/a.test.ts', name: 'a', duration: 12, limit: 5000 },
      { id: 'b > b', file: 'test/b.test.ts', name: 'b', duration: 0 },
      { id: 'c > c', file: 'test/c.test.ts', name: 'c' },
    ],
    modules: [
      {
        file: 'src/api.ts',
        blocks: [region('module', '', 1, 20), region('function', 'get', 2, 5), region('function', 'put', 7, 10), region('function', 'drop', 12, 14)],
        called: Uint32Array.of(sets.intern([0, 1, 2]), sets.intern([0, 1]), sets.intern([0, 1]), sets.intern([2])),
        loaded: Uint8Array.of(1, 0, 0, 0),
        overwritten: Uint32Array.of(sets.intern([]), sets.intern([]), sets.intern([2]), sets.intern([1])),
      },
      {
        file: 'src/http.ts',
        blocks: [region('function', 'send', 1, 4)],
        called: Uint32Array.of(sets.intern([0, 1])),
        loaded: Uint8Array.of(0),
        overwritten: Uint32Array.of(sets.intern([])),
      },
      {
        file: 'src/card.ts',
        blocks: [region('function', 'render', 1, 5)],
        called: Uint32Array.of(sets.intern([1])),
        loaded: Uint8Array.of(0),
        overwritten: Uint32Array.of(sets.intern([])),
      },
    ],
    sets: sets.pool(),
  });
  const file = join(mkdtempSync(join(tmpdir(), 'journey-projection-')), 'journeys.bin');
  writeFileSync(file, bytes);
  return { file, bytes };
}

const { file: FILE, bytes: BYTES } = journey();
const WHOLE = new Map([['src/api.ts', []], ['src/http.ts', []]]);

describe('projecting a journey file whose regions share their case sets', () => {
  it('answers the modules asked as the whole decode does', async () => {
    const decoded = decodeExecutionIndex(BYTES);
    const projected = await projectJourneyFile(FILE, WHOLE);
    expect(projected?.index.modules).toEqual(decoded.modules.filter((module) => WHOLE.has(module.file)));
  });

  it('carries each case as the whole decode does, its time and its limit included', async () => {
    const projected = await projectJourneyFile(FILE, WHOLE);
    expect(projected?.index.tests).toEqual(decodeExecutionIndex(BYTES).tests);
  });

  it('hands the regions that hold the same pair of sets one crossings array, across modules too', async () => {
    const projected = await projectJourneyFile(FILE, WHOLE);
    const [api, http] = projected!.index.modules;
    const [, get, put] = api!.blocks;
    expect(get!.crossings).toBe(http!.blocks[0]!.crossings);
    // `put` holds the same cases as `get` and an overwritten one besides, so its crossings are its own.
    expect(put!.crossings).not.toBe(get!.crossings);
  });
});
