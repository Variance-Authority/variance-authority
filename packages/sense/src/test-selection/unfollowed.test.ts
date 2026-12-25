import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOfFiles, type Relations } from '@variance-authority/core/relate';
import { unfollowedIn, type UnfollowedStarts } from './unfollowed.js';

/** `src/loads.ts` loads a module by a name built at run time; `bin/tool` is a file nothing parses. */
let root: string;
let relations: Relations;

const CLI = 'src/cli.ts';
const WORKER = 'src/worker.ts';
const HELPER = 'test/helper.ts';
const PLAIN = 'test/plain.test.ts';
const TOOL = 'bin/tool';
const LOADS = 'src/loads.ts';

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
    { file: HELPER, edges: [{ to: TOOL, kind: 'depends' }] },
    { file: LOADS, unknown: 'an import() whose specifier is not a literal' },
  ]);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

type Start = { readonly caller: string; readonly program: string | null };

const asked = (...started: Start[]): UnfollowedStarts => unfollowedIn(relations, root)(started);

describe('the programs a test started that selection cannot read', () => {
  it('is nothing for a test that started none, and everything for one nobody watched', () => {
    expect(asked()).toEqual([]);
    expect(unfollowedIn(relations, root)(undefined)).toBe('unwatched');
    expect(unfollowedIn(relations, root)('unwatchable')).toEqual([]);
  });

  it('is nothing for a program the graph reads whole, whoever starts it', () => {
    for (const caller of [HELPER, PLAIN, 'node_modules/tool/start.js']) {
      expect(asked({ caller, program: WORKER })).toEqual([]);
    }
  });

  it('reads built output as the source it was built from', () => {
    expect(asked({ caller: PLAIN, program: 'dist/cli.js' })).toEqual([]);
  });

  it('is each program the graph does not read, once, whatever the module that starts it declares', () => {
    for (const program of [null, 'node_modules/tool/bin.js', TOOL, 'src/gone.ts']) {
      for (const caller of [HELPER, PLAIN]) {
        const start = { caller, program };
        expect(asked(start, start)).toEqual([start]);
      }
    }
  });

  it('is a program whose own imports the graph could not all read', () => {
    expect(asked({ caller: PLAIN, program: LOADS })).toEqual([{ caller: PLAIN, program: LOADS }]);
  });

  it('answers for no program without a graph', () => {
    expect(unfollowedIn(undefined, undefined)([{ caller: PLAIN, program: WORKER }])).toEqual([{ caller: PLAIN, program: WORKER }]);
  });
});
