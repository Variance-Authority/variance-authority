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
const BEHIND = 'src/behind.ts';
const SCRIPTED = 'src/scripted.ts';
const WHOLE = 'src/whole.ts';
const DECLARES = 'src/declares.ts';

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
    { file: 'src/middle.ts', edges: [{ to: LOADS, kind: 'imports' }] },
    { file: BEHIND, edges: [{ to: 'src/middle.ts', kind: 'imports' }] },
    { file: SCRIPTED, edges: [{ to: TOOL, kind: 'asset' }] },
    { file: WHOLE, edges: [{ to: LOADS, kind: 'type' }, { to: 'src/data.json', kind: 'asset' }, { to: 'src/look.css', kind: 'asset' }] },
    { file: 'src/look.css' },
    { file: DECLARES, edges: [{ to: WORKER, kind: 'depends' }], unknown: 'an import() whose specifier is not a literal' },
  ]);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

type Start = { readonly caller: string; readonly program: string | null };

const asked = (...started: Start[]): UnfollowedStarts => unfollowedIn(relations, root)(started, PLAIN);

describe('the programs a test started that selection cannot read', () => {
  it('is nothing for a test that started none, and everything for one nobody watched', () => {
    expect(asked()).toEqual([]);
    expect(unfollowedIn(relations, root)(undefined, PLAIN)).toBe('unwatched');
    expect(unfollowedIn(relations, root)('unwatchable', PLAIN)).toEqual([]);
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
        expect(asked(start, start)).toEqual([caller === HELPER ? { ...start, declared: true } : start]);
      }
    }
  });

  it('is a program whose own imports the graph could not all read', () => {
    expect(asked({ caller: PLAIN, program: LOADS })).toEqual([{ caller: PLAIN, program: LOADS }]);
  });

  it('is a program that loads, at any depth, a file whose imports the graph could not all read', () => {
    expect(asked({ caller: PLAIN, program: BEHIND })).toEqual([{ caller: PLAIN, program: BEHIND }]);
    expect(asked({ caller: PLAIN, program: SCRIPTED })).toEqual([{ caller: PLAIN, program: SCRIPTED }]);
  });

  it('is nothing for a program whose unread import is a type, and whose other files are data or a stylesheet', () => {
    expect(asked({ caller: PLAIN, program: WHOLE })).toEqual([]);
  });

  it('says which programs the test, the module that starts them or the program declares something for', () => {
    const start = { caller: PLAIN, program: null };
    expect(unfollowedIn(relations, root)([start], HELPER)).toEqual([{ ...start, declared: true }]);
    expect(unfollowedIn(relations, root)([start], PLAIN)).toEqual([start]);
    expect(asked({ caller: PLAIN, program: DECLARES })).toEqual([{ caller: PLAIN, program: DECLARES, declared: true }]);
  });

  it('answers for no program without a graph', () => {
    expect(unfollowedIn(undefined, undefined)([{ caller: PLAIN, program: WORKER }], PLAIN)).toEqual([{ caller: PLAIN, program: WORKER }]);
  });
});
