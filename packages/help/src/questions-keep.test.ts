import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as help from '@variance-authority/package/help';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWorkspaceSnapshot } from './snapshot.js';
import { publishWorkspaceFromIndex } from './refresh-native.js';

/**
 * The questions `variance index` keeps when nothing they were read from moved.
 *
 * The keep is decided before any manifest is read: on a workspace of twelve
 * thousand members a read of them holds the JavaScript thread for seconds, and
 * the other follow-ups wait on it. Whatever the reading would have read and
 * moved since — a manifest, a tsconfig, a file an entry is probed at — is
 * published again, and what is published then is what a first index answers.
 */

vi.mock('@variance-authority/package/help', async (original) => {
  const actual = await original<typeof import('@variance-authority/package/help')>();
  return { ...actual, readWorkspaceManifests: vi.fn(actual.readWorkspaceManifests) };
});

const BEGAN = '2026-10-18T00:00:00.000Z';
const temporary: string[] = [];
let root: string;
let index: string;

function write(file: string, contents: string): void {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

function git(...args: string[]): void {
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { cwd: root });
}

function cache(): string {
  const at = mkdtempSync(join(tmpdir(), 'help-questions-keep-cache-'));
  temporary.push(at);
  return join(at, 'source-index.bin');
}

/** Index the checkout and publish its questions, carrying the listing the scan took, as `variance index` does. */
async function indexed(at = index) {
  const update = await updateSourceIndex(root, { index: at });
  return publishWorkspaceFromIndex(root, { index: at, readStartedAt: BEGAN, ...(update.listing === undefined ? {} : { listing: update.listing }) });
}

/** What a first index of the checkout as it is now publishes. */
async function cold() {
  const at = cache();
  await updateSourceIndex(root, { index: at });
  await publishWorkspaceFromIndex(root, { index: at, readStartedAt: BEGAN });
  const { packages, unreadable } = await readWorkspaceSnapshot(root, { index: at });
  return { packages, unreadable };
}

async function published() {
  const { packages, unreadable } = await readWorkspaceSnapshot(root, { index });
  return { packages, unreadable };
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'help-questions-keep-')));
  temporary.push(root);
  write('package.json', JSON.stringify({ name: 'root', private: true, workspaces: ['packages/*'] }));
  write('.gitignore', 'gen/\nmade/\n');
  write('packages/a/package.json', JSON.stringify({ name: 'a', exports: { '.': { 'a-source': './src/index.ts', types: './src/other.ts', default: './dist/index.js' } } }));
  write('packages/a/tsconfig.json', JSON.stringify({ extends: './base' }));
  write('packages/a/base.json', JSON.stringify({ compilerOptions: { customConditions: ['a-source'] } }));
  write('packages/a/src/index.ts', 'export const see = 1;\n');
  write('packages/a/src/other.ts', 'export const other = 1;\n');
  write('packages/b/package.json', JSON.stringify({ name: 'b', exports: { '.': './src/index.ts', './gen': './gen/index.js', './made/*': './made/*.ts' } }));
  write('packages/b/made/one.ts', 'export const one = 1;\n');
  write('packages/b/src/index.ts', "import { see } from 'a';\nexport const b = see;\n");
  git('init', '--quiet');
  git('add', '.');
  git('commit', '--quiet', '-m', 'fixture');
  index = cache();
  await indexed();
  vi.mocked(help.readWorkspaceManifests).mockClear();
});

afterAll(() => {
  for (const dir of temporary) rmSync(dir, { recursive: true, force: true });
});

describe('keeping the questions over a listing of the checkout', () => {
  it('keeps them without reading a manifest when nothing moved', async () => {
    expect(await indexed()).toMatchObject({ kept: true });
    expect(help.readWorkspaceManifests).not.toHaveBeenCalled();
  });

  it('keeps them after an edit was published over them, and still asks every path the manifests were read at', async () => {
    write('packages/a/src/index.ts', 'export const see = 2;\nexport const seen = 3;\n');
    expect(await indexed()).toMatchObject({ kept: false });
    expect(await published()).toEqual(await cold());
    vi.mocked(help.readWorkspaceManifests).mockClear();

    expect(await indexed()).toMatchObject({ kept: true });
    expect(help.readWorkspaceManifests).not.toHaveBeenCalled();

    write('packages/b/gen/index.d.ts', 'export declare const generated: number;\n');
    expect(await indexed()).toMatchObject({ kept: false });
    expect(await published()).toEqual(await cold());
  });

  it.each([
    ['a manifest', () => write('packages/b/package.json', JSON.stringify({ name: 'b', exports: { '.': './src/index.ts', './again': './src/index.ts' } }))],
    ['the members', () => write('packages/c/package.json', JSON.stringify({ name: 'c', exports: './src/index.ts' }))],
    ['an ignored member', () => write('packages/gen/package.json', JSON.stringify({ name: 'gen', exports: './index.js' }))],
    ['the custom conditions of a tsconfig', () => write('packages/a/tsconfig.json', JSON.stringify({ compilerOptions: {} }))],
    ['the config a tsconfig extends', () => write('packages/a/base.json', JSON.stringify({ compilerOptions: {} }))],
    ['an ignored file an entry is probed at', () => write('packages/b/gen/index.d.ts', 'export declare const generated: number;\n')],
    ['an ignored directory a wildcard export lists', () => write('packages/b/made/more.ts', 'export const more = 1;\n')],
  ])('publishes what a first index does when %s moved', async (_moved, edit) => {
    edit();

    expect(await indexed()).toMatchObject({ kept: false });
    expect(await published()).toEqual(await cold());
  });
});
