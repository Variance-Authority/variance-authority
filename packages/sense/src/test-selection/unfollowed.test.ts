import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOfFiles, type Relations } from '@variance-authority/core/relate';
import { unfollowedIn, type UnfollowedStarts } from './unfollowed.js';

/** `helper.ts` declares `src/cli.ts`; `test/own.test.ts` declares `src/worker.ts`; `test/tooled.test.ts` declares `bin/tool`, which nothing parses; `test/loads.test.ts` declares `src/loads.ts`, which loads a module by a name built at run time; `test/plain.test.ts` declares nothing. */
let root: string;
let relations: Relations;

const CLI = 'src/cli.ts';
const WORKER = 'src/worker.ts';
const HELPER = 'test/helper.ts';
const OWN = 'test/own.test.ts';
const PLAIN = 'test/plain.test.ts';
const TOOL = 'bin/tool';
const TOOLED = 'test/tooled.test.ts';
const LOADS = 'src/loads.ts';
const LOADED = 'test/loads.test.ts';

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
    { file: TOOLED, edges: [{ to: TOOL, kind: 'depends' }] },
    { file: LOADS, unknown: 'an import() whose specifier is not a literal' },
    { file: LOADED, edges: [{ to: LOADS, kind: 'depends' }] },
  ]);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

type Start = { readonly caller: string; readonly program: string | null };

const asked = (test: string, ...started: Start[]): UnfollowedStarts => unfollowedIn(relations, root)(test, started);

describe('what of a test’s started programs no declaration answers for', () => {
  it('is nothing for a test that started none, and everything for one nobody watched', () => {
    expect(asked(PLAIN)).toEqual([]);
    expect(unfollowedIn(relations, root)(PLAIN, undefined)).toBe('unwatched');
    expect(unfollowedIn(relations, root)(PLAIN, 'unwatchable')).toEqual([]);
  });

  it('is the program neither the module that starts it nor the test names, once', () => {
    const start = { caller: HELPER, program: WORKER };
    expect(asked(PLAIN, start, start)).toEqual([{ ...start, why: 'undeclared' }]);
    expect(asked(OWN, start)).toEqual([]);
    expect(asked(PLAIN, { caller: HELPER, program: CLI })).toEqual([]);
  });

  it('is a program started by an installed module, until the test names it', () => {
    const start = { caller: 'node_modules/tool/start.js', program: WORKER };
    expect(asked(PLAIN, start)).toEqual([{ ...start, why: 'undeclared' }]);
    expect(asked(OWN, start)).toEqual([]);
  });

  it('reads built output as the source it was built from', () => {
    expect(asked(PLAIN, { caller: HELPER, program: 'dist/cli.js' })).toEqual([]);
    expect(asked(PLAIN, { caller: PLAIN, program: 'dist/cli.js' })).toEqual([{ caller: PLAIN, program: CLI, why: 'undeclared' }]);
  });

  it('takes no declaration of another file for a program the graph does not read', () => {
    for (const program of [null, 'node_modules/tool/bin.js', TOOL, 'src/gone.ts']) {
      for (const caller of [HELPER, PLAIN]) {
        expect(asked(PLAIN, { caller, program })).toEqual([{ caller, program, why: 'unread' }]);
      }
    }
  });

  it('does not take a file nothing parses as named by itself: what it loads is still unsaid', () => {
    expect(asked(TOOLED, { caller: TOOLED, program: TOOL })).toEqual([{ caller: TOOLED, program: TOOL, why: 'unread' }]);
  });

  it('does not take a declared program as followed when the graph could not read all it imports', () => {
    for (const test of [LOADED, PLAIN]) {
      expect(asked(test, { caller: test, program: LOADS })).toEqual([{ caller: test, program: LOADS, why: 'unread' }]);
    }
  });

  it('answers for no program without a graph', () => {
    expect(unfollowedIn(undefined, undefined)(OWN, [{ caller: OWN, program: WORKER }]))
      .toEqual([{ caller: OWN, program: WORKER, why: 'unread' }]);
  });
});
