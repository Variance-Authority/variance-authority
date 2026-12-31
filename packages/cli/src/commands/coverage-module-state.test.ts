import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import type { StateBinding } from '@variance-authority/sense/coverage-count';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { moduleStateLines, moduleStateMarkdown } from './coverage-module-state-text.js';

const CART = `import { Store } from './store';

let total = 0;
const prices = new Map<string, number>();
const last: { name?: string } = {};
const store = new Store();
export function add(name: string, price: number): void {
  prices.set(name, price);
  total += price;
  last.name = name;
  store.set(name, price);
}
export function quote(): number {
  let total = 1;
  total += 1;
  return total;
}
export function reset(): void {
  prices.clear();
}
`;

const UNSEEN = 'not seen: a value changed through another name or by a function it was handed to, a write in a field or a static block of a top-level class, a method named by a computed key, and a method called on anything but a variable declared with a new array, Map, Set, WeakMap or WeakSet';

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

const MOVED = 'let visits = 0;\nexport function visit(): void { visits += 1; }\n';

let cache: string;
let root: string;
let previous: string | undefined;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-module-state-cache-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  root = await mkdtemp(join(tmpdir(), 'variance-module-state-'));
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(join(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src/cart.ts'), CART);
  await writeFile(join(root, 'src/store.ts'), 'export class Store { set(_name: string, _price: number): void {} }\n');
  await writeFile(join(root, 'src/moved.ts'), MOVED);
  const at = testCoverageFile(root, { suite: 'unit' });
  await mkdir(dirname(at), { recursive: true });
  const functions = [{ name: 'add', startLine: 7, endLine: 12 }, { name: 'quote', startLine: 13, endLine: 17 }];
  await writeTestCoverage(at, {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: [{ file: 'src/a.test.ts', complete: true, preconditions: [] }],
    modules: [{
      file: 'src/cart.ts', sourceDigest: digestString(CART), instrumented: true,
      blocks: [
        { ordinal: 0, kind: 'module', digest: digestString('module'), name: '', path: 'module', startLine: 1, endLine: 20, source: true, testFiles: ['src/a.test.ts'], loadedBy: ['src/a.test.ts'] },
        ...functions.map((one, at) => ({ ordinal: at + 1, kind: 'function' as const, digest: digestString(one.name), path: 'entry', source: true, testFiles: ['src/a.test.ts'], loadedBy: [], ...one })),
      ],
    }, {
      file: 'src/moved.ts', sourceDigest: digestString(MOVED), instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: digestString('moved'), name: '', path: 'module', startLine: 1, endLine: 2, source: true, testFiles: ['src/a.test.ts'], loadedBy: ['src/a.test.ts'] }],
    }, {
      file: 'src/page.vue', sourceDigest: digestString('page'), instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: digestString('page'), name: '', path: 'module', startLine: 1, endLine: 1, source: true, testFiles: ['src/a.test.ts'], loadedBy: ['src/a.test.ts'] }],
    }],
  }, {
    index: encodeExecutionIndex({
      tests: [{ id: 'a', file: 'src/a.test.ts', name: 'one', stopped: false }],
      // `reset` is in the text and not in the record.
      modules: [{ file: 'src/cart.ts', blocks: functions.map((one) => ({ kind: 'function', path: 'entry', source: true, crossings: [{ test: 0, distance: 1 }], ...one })) }, { file: 'src/moved.ts', blocks: [] }, { file: 'src/page.vue', blocks: [] }],
    }),
  });
});

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(cache, { recursive: true, force: true });
  await rm(root, { recursive: true, force: true });
});

describe('coverage --module-state', () => {
  it('lists each write a recorded function makes, and neither a same-named local nor a method of the project\'s own object', async () => {
    const answer = await ask(['coverage', '--root', root, '--module-state', '--format', 'json']);

    expect(answer.err).toBe('');
    expect(JSON.parse(answer.out)).toMatchObject({
      moduleState: {
        bindings: [
          { file: 'src/cart.ts', name: 'total', line: 3, writes: [{ line: 9, kind: 'assign' }] },
          { file: 'src/cart.ts', name: 'prices', line: 4, writes: [{ line: 8, kind: 'method', method: 'set' }] },
          { file: 'src/cart.ts', name: 'last', line: 5, writes: [{ line: 10, kind: 'member' }] },
        ],
        unread: [
          { file: 'src/moved.ts', why: 'the record holds none of its functions that write' },
          { file: 'src/page.vue', why: 'it is not JavaScript or TypeScript' },
        ],
      },
    });
  });

  it('says what each write does, and what it cannot see', async () => {
    const answer = await ask(['coverage', '--root', root, '--module-state']);

    expect(answer.code).toBe(0);
    expect(answer.out).toContain('module state that functions write: 3 in 1 file\n');
    expect(answer.out).toMatch(/src\/cart\.ts:3\s+total\s+assigned 9\n/u);
    expect(answer.out).toMatch(/src\/cart\.ts:4\s+prices\s+set 8\n/u);
    expect(answer.out).toMatch(/src\/cart\.ts:5\s+last\s+member 10\n/u);
    expect(answer.out).toContain(UNSEEN);
  });

  it('says nothing of module state when it was not asked', async () => {
    const answer = await ask(['coverage', '--root', root, '--format', 'json']);

    expect(JSON.parse(answer.out)).not.toHaveProperty('moduleState');
  });

  it.each(['html', 'badge'])('refuses --format %s, which draws none of it', async (format) => {
    const answer = await ask(['coverage', '--root', root, '--module-state', '--format', format]);

    expect(answer.code).toBe(2);
    expect(answer.err).toContain('draws no module state');
  });
});

describe('the module-state list', () => {
  const binding = (line: number, writes = 1): StateBinding =>
    ({ file: 'src/a.ts', name: 'cache', line, writes: Array.from({ length: writes }, (_, at) => ({ line: at + 1, kind: 'assign' as const })) });

  it('names twenty bindings and five writes of each, and counts the rest', () => {
    const state = { bindings: Array.from({ length: 23 }, (_, at) => binding(at + 1, 7)), unread: [] };

    expect(moduleStateLines(state).filter((line) => line.endsWith('assigned 5 and 2 more'))).toHaveLength(20);
    expect(moduleStateLines(state)).toContain('  3 more: `--format json`');
    expect(moduleStateMarkdown(state)).toContain('3 more: `--format json`');
  });

  it('is a closed table in markdown, with what was not read under it', () => {
    const unread = ['b', 'c', 'd', 'e'].map((name) => ({ file: `src/${name}.ts`, why: 'it does not parse' }));

    expect(moduleStateMarkdown({ bindings: [binding(3)], unread })).toEqual([
      '', '<details><summary>Module state that functions write</summary>', '',
      '**module state that functions write**: 1 in 1 file', '', '| At | Name | Writes |', '|---|---|---|',
      '| `src/a.ts:3` | `cache` | assigned 1 |', '', UNSEEN, '',
      'not read, so what they write is not known: src/b.ts (it does not parse), src/c.ts (it does not parse), src/d.ts (it does not parse) and 1 more: `--format json`',
      '', '</details>',
    ]);
  });

  it('says what it cannot see when it found nothing, and names what it could not read', () => {
    const state = { bindings: [], unread: [{ file: 'src/b.ts', why: 'it does not parse' }] };

    expect(moduleStateLines(state)).toEqual([
      'no recorded function was seen to write a top-level binding of its module',
      `  ${UNSEEN}`,
      'not read, so what they write is not known: src/b.ts (it does not parse)',
    ]);
    expect(moduleStateMarkdown(state)).toEqual([
      '', `no recorded function was seen to write a top-level binding of its module; ${UNSEEN}`,
      '', 'not read, so what they write is not known: src/b.ts (it does not parse)',
    ]);
  });
});
