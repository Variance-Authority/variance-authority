import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { moduleState } from './module-state.js';

const FILE = 'src/count.ts';
const TEXT = `let count = 0;
export function up() { count += 1; }
export function reset() { count = 0; }
`;

/** A suite whose record holds these functions of the module, one to a line. */
const suite = (name: string, functions: readonly (readonly [string, number])[]) => ({
  name,
  index: {
    tests: [{ id: name, file: `src/${name}.test.ts`, name: 'one', stopped: false }],
    modules: [{
      file: FILE,
      blocks: functions.map(([called, line]) => ({ kind: 'function' as const, name: called, path: 'entry', startLine: line, endLine: line, source: true, crossings: [{ test: 0, distance: 1 }] })),
    }],
  },
});

it('lists a binding once with the writes of every suite, in line order, each write once', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'variance-module-state-')));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(dirname(join(root, FILE)), { recursive: true });
  await writeFile(join(root, FILE), TEXT);

  const later = suite('later', [['reset', 3]]);
  const both = suite('both', [['up', 2], ['reset', 3]]);

  expect(moduleState(root, [later, both], [{}, {}])).toEqual({
    bindings: [{ file: FILE, name: 'count', line: 1, writes: [{ line: 2, kind: 'assign' }, { line: 3, kind: 'assign' }] }],
    unread: [],
  });
});
