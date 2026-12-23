import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOfFiles, type Relations } from '@variance-authority/core/relate';
import type { TestCoverageView } from './format-view.js';
import { startsOf, unfollowedIn } from './unfollowed.js';

/** `helper.ts` declares `src/cli.ts`; `test/own.test.ts` declares `src/worker.ts`; `test/plain.test.ts` declares nothing. */
let root: string;
let relations: Relations;

const CLI = 'src/cli.ts';
const WORKER = 'src/worker.ts';
const HELPER = 'test/helper.ts';
const OWN = 'test/own.test.ts';
const PLAIN = 'test/plain.test.ts';

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-unfollowed-'));
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'package.json'), '{}');
  await writeFile(join(root, 'tsconfig.json'), '{ "compilerOptions": { "outDir": "./dist", "rootDir": "./src" } }');
  await writeFile(join(root, CLI), 'export const cli = 1;\n');
  relations = relationsOfFiles([
    { file: CLI },
    { file: WORKER },
    { file: PLAIN },
    { file: HELPER, edges: [{ to: CLI, kind: 'depends' }, { to: WORKER, kind: 'static' }] },
    { file: OWN, edges: [{ to: WORKER, kind: 'depends' }] },
  ]);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const asked = (test: string, ...started: { caller: string; program: string | null }[]) => unfollowedIn(relations, root)(test, started);

describe('what of a test’s started programs no declaration answers for', () => {
  it('is nothing for a test that started none, and everything for one nobody watched', () => {
    expect(asked(PLAIN)).toEqual([]);
    expect(unfollowedIn(relations, root)(PLAIN, undefined)).toBe('unwatched');
    expect(unfollowedIn(relations, root)(PLAIN, 'unwatchable')).toEqual([]);
  });

  it('is the program neither the module that starts it nor the test names, once', () => {
    const start = { caller: HELPER, program: WORKER };
    expect(asked(PLAIN, start, start)).toEqual([start]);
    expect(asked(OWN, start)).toEqual([]);
    expect(asked(PLAIN, { caller: HELPER, program: CLI })).toEqual([]);
  });

  it('reads built output as the source it was built from', () => {
    expect(asked(PLAIN, { caller: HELPER, program: 'dist/cli.js' })).toEqual([]);
    expect(asked(PLAIN, { caller: PLAIN, program: 'dist/cli.js' })).toEqual([{ caller: PLAIN, program: CLI }]);
  });

  it('takes a declaration as the word for a program that is no file of the graph', () => {
    for (const program of [null, 'node_modules/tool/bin.js']) {
      expect(asked(PLAIN, { caller: HELPER, program })).toEqual([]);
      expect(asked(PLAIN, { caller: PLAIN, program })).toEqual([{ caller: PLAIN, program: null }]);
    }
  });

  it('does not take a declaration that names another program the test starts', () => {
    expect(asked(PLAIN, { caller: HELPER, program: CLI }, { caller: HELPER, program: null })).toEqual([{ caller: HELPER, program: null }]);
  });

  it('answers for no program without a graph', () => {
    expect(unfollowedIn(undefined, undefined)(OWN, [{ caller: OWN, program: WORKER }])).toEqual([{ caller: OWN, program: null }]);
  });
});

it('a snapshot that holds no durations came from the JVM, where no start can be watched', () => {
  expect(startsOf({} as TestCoverageView, 0)).toBe('unwatchable');
});
