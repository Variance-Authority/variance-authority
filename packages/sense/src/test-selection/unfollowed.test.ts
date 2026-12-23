import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOfFiles, type Relations } from '@variance-authority/core/relate';
import { unfollowedIn, type StartsRead } from './unfollowed.js';

/** `helper.ts` declares `src/cli.ts`; `test/own.test.ts` declares `src/worker.ts`; `test/tooled.test.ts` declares `bin/tool`, which nothing parses; `test/plain.test.ts` declares nothing. */
let root: string;
let relations: Relations;

const CLI = 'src/cli.ts';
const WORKER = 'src/worker.ts';
const HELPER = 'test/helper.ts';
const OWN = 'test/own.test.ts';
const PLAIN = 'test/plain.test.ts';
const TOOL = 'bin/tool';
const TOOLED = 'test/tooled.test.ts';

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
  ]);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

type Start = { readonly caller: string; readonly program: string | null };

/** What is asked of `test` where the change touches `changed`. */
const askedOver = (changed: readonly string[], test: string, ...started: Start[]): StartsRead =>
  unfollowedIn(relations, root, changed)(test, started);
const asked = (test: string, ...started: Start[]) => askedOver([], test, ...started);
const none = { open: [], vouched: [] };

describe('what of a test’s started programs no declaration answers for', () => {
  it('is nothing for a test that started none, and everything for one nobody watched', () => {
    expect(asked(PLAIN)).toEqual(none);
    expect(unfollowedIn(relations, root, [])(PLAIN, undefined)).toEqual({ open: 'unwatched', vouched: [] });
    expect(unfollowedIn(relations, root, [])(PLAIN, 'unwatchable')).toEqual(none);
  });

  it('is the program neither the module that starts it nor the test names, once', () => {
    const start = { caller: HELPER, program: WORKER };
    expect(asked(PLAIN, start, start)).toEqual({ open: [{ ...start, why: 'undeclared' }], vouched: [] });
    expect(asked(OWN, start)).toEqual(none);
    expect(asked(PLAIN, { caller: HELPER, program: CLI })).toEqual(none);
  });

  it('reads built output as the source it was built from', () => {
    expect(asked(PLAIN, { caller: HELPER, program: 'dist/cli.js' })).toEqual(none);
    expect(asked(PLAIN, { caller: PLAIN, program: 'dist/cli.js' })).toEqual({ open: [{ caller: PLAIN, program: CLI, why: 'undeclared' }], vouched: [] });
  });

  it('takes a declaration as its author’s word for a program the graph does not read, and says so', () => {
    for (const program of [null, 'node_modules/tool/bin.js', TOOL]) {
      expect(asked(PLAIN, { caller: HELPER, program })).toEqual({ open: [], vouched: [{ caller: HELPER, program }] });
      expect(asked(PLAIN, { caller: PLAIN, program })).toEqual({ open: [{ caller: PLAIN, program, why: 'unread' }], vouched: [] });
    }
  });

  it('does not take a declaration that names a program the test starts as the word for another', () => {
    expect(asked(PLAIN, { caller: HELPER, program: CLI }, { caller: HELPER, program: null }))
      .toEqual({ open: [{ caller: HELPER, program: null, why: 'unread' }], vouched: [] });
  });

  it('does not take a file nothing parses as named by itself: what it loads is still unsaid', () => {
    expect(asked(TOOLED, { caller: TOOLED, program: TOOL })).toEqual({ open: [{ caller: TOOLED, program: TOOL, why: 'unread' }], vouched: [] });
  });

  it('takes no word for a program the change touches', () => {
    const start = { caller: HELPER, program: TOOL };
    expect(askedOver([TOOL], PLAIN, start)).toEqual({ open: [{ ...start, why: 'changed' }], vouched: [] });
    expect(askedOver(['src/else.ts'], PLAIN, start)).toEqual({ open: [], vouched: [start] });
  });

  it('takes no word for a program whose source the change removed, started by its own name or as built output', () => {
    for (const program of ['src/gone.ts', 'dist/gone.js']) {
      expect(askedOver(['src/gone.ts'], PLAIN, { caller: HELPER, program }))
        .toEqual({ open: [{ caller: HELPER, program: 'src/gone.ts', why: 'changed' }], vouched: [] });
    }
  });

  it('answers for no program without a graph', () => {
    expect(unfollowedIn(undefined, undefined, [])(OWN, [{ caller: OWN, program: WORKER }]))
      .toEqual({ open: [{ caller: OWN, program: WORKER, why: 'unread' }], vouched: [] });
  });
});
