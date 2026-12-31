import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import * as help from '@variance-authority/package/help';
import * as sense from '@variance-authority/sense/published';
import { openQuestionsStore } from '@variance-authority/sense/names';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as read from './read.js';
import { publishedGeneration, publishedHead, readWorkspaceSnapshot, workspaceSnapshotPath } from './snapshot.js';
import { publishHelp, publishWorkspaceFromIndex } from './refresh-native.js';

/**
 * The questions `variance index` publishes, with the manifests read once.
 *
 * Publishing reads the value off the index `variance index` just saved, on
 * the first run as on every other, and keeps the value published last when
 * the index did not move. Each read once read every manifest for itself, twice
 * over: once for what each package publishes and once for where an import
 * between packages lands. On a product that lists two thousand members a read
 * of them is seconds.
 */

vi.mock('@variance-authority/package/help', async (original) => {
  const actual = await original<typeof import('@variance-authority/package/help')>();
  return {
    ...actual,
    readImportTargets: vi.fn(actual.readImportTargets),
    readOfferings: vi.fn(actual.readOfferings),
    readWorkspaceManifests: vi.fn(actual.readWorkspaceManifests),
  };
});

vi.mock('@variance-authority/sense/published', async (original) => {
  const actual = await original<typeof import('@variance-authority/sense/published')>();
  return { ...actual, updateSourceIndex: vi.fn(actual.updateSourceIndex) };
});

/** Every read of the manifests since `beforeEach`, by the function that made it. */
function manifestReads(): Record<string, number> {
  return {
    readImportTargets: vi.mocked(help.readImportTargets).mock.calls.length,
    readOfferings: vi.mocked(help.readOfferings).mock.calls.length,
    readWorkspaceManifests: vi.mocked(help.readWorkspaceManifests).mock.calls.length,
  };
}

const ONCE = { readImportTargets: 0, readOfferings: 0, readWorkspaceManifests: 1 };

function forget(): void {
  vi.mocked(help.readImportTargets).mockClear();
  vi.mocked(help.readOfferings).mockClear();
  vi.mocked(help.readWorkspaceManifests).mockClear();
  vi.mocked(sense.updateSourceIndex).mockClear();
}

/** When `variance index` began reading, which the publish that follows it cannot know for itself. */
const BEGAN = '2026-10-18T00:00:00.000Z';

const temporary: string[] = [];
let root: string;
let index: string;

function write(file: string, contents: string): void {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'help-publish-from-index-')));
  temporary.push(root);
  write('package.json', JSON.stringify({ name: 'root', private: true, workspaces: ['packages/a', 'packages/b'] }));
  write('packages/a/package.json', JSON.stringify({ name: 'a', exports: { '.': './src/index.ts' } }));
  write('packages/a/src/index.ts', 'export const see = 1;\n');
  write('packages/b/package.json', JSON.stringify({ name: 'b', exports: { '.': './src/index.ts' } }));
  write('packages/b/src/index.ts', "import { see } from 'a';\nexport const b = see;\n");
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'fixture'], { cwd: root });
  const cache = mkdtempSync(join(tmpdir(), 'help-publish-from-index-cache-'));
  temporary.push(cache);
  index = join(cache, 'source-index.bin');
  // Current, as `variance index` leaves it before it publishes.
  await updateSourceIndex(root, { index });
  forget();
});

afterAll(() => {
  for (const dir of temporary) rmSync(dir, { recursive: true, force: true });
});

/** The time the published value says its read began. */
async function publishedReadStart(): Promise<unknown> {
  return (await publishedHead(root, index))?.readStartedAt;
}

describe('publishing the questions from the index', () => {
  it('publishes from the index without scanning the checkout when nothing was published before', async () => {
    const published = await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(published).toEqual({ generation: expect.any(String), kept: false, line: `questions: published at ${index}.help.bin` });
    expect(await publishedGeneration(root, index)).toBe(published?.generation);
    expect(manifestReads()).toEqual(ONCE);
    expect(sense.updateSourceIndex).not.toHaveBeenCalled();
  });

  it.each([
    ['the members moved', () => write('package.json', JSON.stringify({ name: 'root', private: true, workspaces: ['packages/a'] }))],
    ['the exported names moved', () => write('packages/a/src/index.ts', 'export const see = 1;\nexport const more = 2;\n')],
    ['a file nothing publishes moved', () => write('packages/b/src/index.ts', "import { see } from 'a';\nexport const b = see + 1;\n")],
    ['nothing moved', () => undefined],
  ])('reads the manifests once when it publishes after %s', async (_moved, edit) => {
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    edit();
    await updateSourceIndex(root, { index });
    forget();

    const published = await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(await publishedGeneration(root, index)).toBe(published?.generation);
    expect(manifestReads()).toEqual(ONCE);
    expect(sense.updateSourceIndex).not.toHaveBeenCalled();
  });

  /** Every file beside the index, with its size and when it was last written. */
  const written = (): readonly string[] => readdirSync(dirname(index))
    .map((name) => { const at = statSync(join(dirname(index), name)); return `${name} ${at.size} ${at.mtimeMs}`; })
    .toSorted(codeUnitOrder);

  it('writes no file when the index did not move since the value was published, and says it kept the value', async () => {
    const published = await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    const before = written();

    expect(await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN })).toEqual({ generation: published?.generation, kept: true });
    expect(written()).toEqual(before);
  });

  /** The file the published store's rows are in. */
  async function rowsFile(): Promise<string> {
    const files = await openQuestionsStore(workspaceSnapshotPath(index));
    files.close();
    return files.rows.path;
  }

  /** Take the published store's rows away, and leave its head: all a keep check reads of its generation. */
  async function cutToHead(): Promise<void> {
    rmSync(await rowsFile());
  }

  /** Cut the last `bytes` bytes off the published store's rows. */
  async function cutBody(bytes: number): Promise<void> {
    const rows = await rowsFile();
    const held = readFileSync(rows);
    writeFileSync(rows, held.subarray(0, held.length - bytes));
  }

  it.each([
    ['cut to its head', cutToHead],
    ['cut a few bytes short', () => cutBody(11)],
  ])('publishes again over a store %s, though its head says it is current', async (_cut, cut) => {
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    await cut();
    await expect(readWorkspaceSnapshot(root, { index })).rejects.toThrow('no readable workspace snapshot');

    expect(await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN })).toMatchObject({ kept: false });
    await expect(readWorkspaceSnapshot(root, { index })).resolves.toBeDefined();
  });

  it('publishes again when a manifest moved and the index did not', async () => {
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    write('packages/b/package.json', JSON.stringify({ name: 'b', exports: { '.': './src/index.ts', './again': './src/index.ts' } }));

    expect(await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN }))
      .toMatchObject({ kept: false, line: `questions: published at ${index}.help.bin (read whole: what a package's manifest offers changed, or a package was added, removed or moved)` });
  });

  it('publishes again for another checkout asking at the same index', async () => {
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    const other = realpathSync(mkdtempSync(join(tmpdir(), 'help-publish-from-index-other-')));
    temporary.push(other);
    cpSync(root, other, { recursive: true });

    expect(await publishWorkspaceFromIndex(other, { index, readStartedAt: BEGAN })).toMatchObject({ kept: false });
    expect((await publishedHead(other, index))?.root).toBe(other);
  });

  it('names the openings the manifests could not read first, then the files the index could not, then why, each in path order', async () => {
    write('packages/a/package.json', JSON.stringify({ name: 'a', exports: { '.': './src/index.ts', './stale': { types: './dist/stale.d.ts' } } }));
    write('packages/a/tsconfig.json', JSON.stringify({ compilerOptions: { rootDir: './src', outDir: './dist' } }));
    const unread = 'export const load = (at: string) => import(at);\n';
    write('packages/b/src/late.ts', unread);
    write('packages/a/src/late.ts', unread);
    write('packages/b/src/early.ts', unread);
    await updateSourceIndex(root, { index });

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    const { unreadable } = await readWorkspaceSnapshot(root, { index });
    expect(unreadable[0]).toMatch(/^a \.\/stale — /);
    const why = ' — an `import()` whose specifier is not a literal';
    expect(unreadable.slice(1)).toEqual([
      'packages/a/src/late.ts', 'packages/b/src/early.ts', 'packages/b/src/late.ts',
      `packages/a/src/late.ts${why}`, `packages/b/src/early.ts${why}`, `packages/b/src/late.ts${why}`,
    ]);
  });

  it('reads the workspace for a question with no parse handed to JavaScript', async () => {
    await read.readWorkspace(root, { index });

    expect(sense.updateSourceIndex).toHaveBeenCalled();
    for (const [, options] of vi.mocked(sense.updateSourceIndex).mock.calls) {
      expect(options).not.toHaveProperty('parsed');
      expect(options).not.toHaveProperty('indexed');
    }
  });

  /** The entry `a` publishes as `name` in the value on disk. */
  const published = async (name: string) => (await readWorkspaceSnapshot(root, { index })).packages
    .flatMap((held) => held.openings)
    .flatMap((opening) => opening.entries)
    .find((entry) => entry.name === name);

  it('publishes each re-export from the target of its binding', async () => {
    write('packages/a/package.json', JSON.stringify({ name: 'a', exports: './src/index.ts', imports: { '#dep': './src/runtime.js' } }));
    write('tsconfig.json', JSON.stringify({ compilerOptions: { paths: { '#dep': ['./packages/a/src/project.d.ts'] } } }));
    write('packages/a/src/index.ts', "import type { Other as Shape } from './provider';\nexport { type Shape } from './provider';\nexport type { Shape as LocalAlias };\nexport { observe, type Mode } from '#dep';\n");
    write('packages/a/src/provider.d.ts', 'export interface Shape { size: number }\nexport type Other = string;\n');
    write('packages/a/src/runtime.js', 'export function observe() {}\n');
    write('packages/a/src/project.d.ts', "export type Mode = 'observed';\n");
    await updateSourceIndex(root, { index });
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect.soft(await published('Shape')).toMatchObject({ at: 'packages/a/src/provider.d.ts', kind: 'interface' });
    expect.soft(await published('LocalAlias')).toMatchObject({ at: 'packages/a/src/provider.d.ts', kind: 'type', declared: 'Other' });
    expect.soft(await published('observe')).toMatchObject({ at: 'packages/a/src/runtime.js', kind: 'function' });
    expect.soft(await published('Mode')).toMatchObject({ at: 'packages/a/src/project.d.ts', kind: 'type' });
  });

  it.each([
    ['moved', '// one\n// two\nexport const see = 1;\n', { line: 3 }],
    ['rewrote', 'export const see: number = 1;\n', { signature: 'const see: number' }],
    ['documented', '/** What it sees. */\nexport const see = 1;\n', { line: 2, doc: 'What it sees.' }],
  ])('reads the workspace when a file %s a declaration it publishes', async (_edit, text, expected) => {
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    write('packages/a/src/index.ts', text);
    await updateSourceIndex(root, { index });
    forget();

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(await published('see')).toMatchObject(expected);
  });

  it('reads the workspace when a declaration moves under an export statement that stays', async () => {
    write('packages/a/src/index.ts', 'export { see };\nconst see = 1;\n');
    await updateSourceIndex(root, { index });
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    write('packages/a/src/index.ts', 'export { see };\n// one\nconst see = 1;\n');
    await updateSourceIndex(root, { index });
    forget();

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect((await published('see'))?.line).toBe(3);
  });

  it.each([
    ['`export *`', 'export const other = 2;\n', "export * from './deep.js';\nexport * from './other.js';\n", "export * from './other.js';\n"],
    ['`export … from` that leads elsewhere', 'export const deep = 2;\n', "export { deep } from './deep.js';\n", "export { deep } from './other.js';\n"],
  ])('reads the workspace when a barrel between an entry and a name drops or moves its %s', async (_edit, other, kept, cut) => {
    write('packages/a/src/index.ts', "export * from './mid.js';\n");
    write('packages/a/src/mid.ts', kept);
    write('packages/a/src/deep.ts', 'export const deep = 1;\n');
    write('packages/a/src/other.ts', other);
    await updateSourceIndex(root, { index });
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    const before = await published('deep');
    write('packages/a/src/mid.ts', cut);
    await updateSourceIndex(root, { index });
    forget();

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(before?.at).toBe('packages/a/src/deep.ts');
    expect((await published('deep'))?.at).not.toBe('packages/a/src/deep.ts');
  });

  /**
   * One exported name and one target file on both sides of the edit: only the
   * binding it takes out of that file moved, which every one of these publishes
   * something else for.
   */
  const RETARGETED = [
    ['a named binding', 'shared', "export { foo as shared } from './implementation.js';\n", "export { bar as shared } from './implementation.js';\n", { line: 2, signature: 'const bar' }],
    ['the default', 'shared', "export { default as shared } from './implementation.js';\n", "export { bar as shared } from './implementation.js';\n", { line: 2, signature: 'const bar' }],
    ['a whole module', 'ns', "export * as ns from './implementation.js';\n", "export { ns } from './implementation.js';\n", { line: 3, signature: 'const ns' }],
    ['a binding it imported first', 'shared', "import { foo } from './implementation.js';\nexport { foo as shared };\n", "import { bar } from './implementation.js';\nexport { bar as shared };\n", { line: 2, signature: 'const bar' }],
    ['a binding it renamed on the way in', 'shared', "import { foo as held } from './implementation.js';\nexport { held as shared };\n", "import { bar as held } from './implementation.js';\nexport { held as shared };\n", { line: 2, signature: 'const bar' }],
  ] as const;
  const IMPLEMENTATION = 'export const foo = 1;\nexport const bar = 2;\nexport const ns = 3;\nexport default function whole(): void {}\n';

  const retargeting = async (before: string): Promise<void> => {
    write('packages/a/src/index.ts', before);
    write('packages/a/src/implementation.ts', IMPLEMENTATION);
    await updateSourceIndex(root, { index });
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
  };

  it.each(RETARGETED)('reads the workspace when `variance index` finds an entry passing on another binding in place of %s', async (_binding, name, before, after, expected) => {
    await retargeting(before);
    write('packages/a/src/index.ts', after);
    await updateSourceIndex(root, { index });
    forget();

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(await published(name)).toMatchObject(expected);
  });

  it.each(RETARGETED)('documents the workspace when a refresh of the changed file finds another binding in place of %s', async (_binding, name, before, after, expected) => {
    await retargeting(before);
    const documented = await read.readWorkspaceForAnswer(root, { index });
    write('packages/a/src/index.ts', after);

    const refreshed = await read.refreshWorkspace(root, documented, { index, changed: ['packages/a/src/index.ts'] });

    expect(refreshed.packages.flatMap((held) => held.openings).flatMap((opening) => opening.entries).find((entry) => entry.name === name)).toMatchObject(expected);
  });

  it('refreshes from the index over barrels that did not change', async () => {
    write('packages/a/src/index.ts', "export * from './mid.js';\nexport { deep as renamed } from './deep.js';\nexport { default as whole } from './deep.js';\nexport * as ns from './deep.js';\n");
    write('packages/a/src/mid.ts', "export * from './deep.js';\n");
    write('packages/a/src/deep.ts', 'export const deep = 1;\nexport default function kept(): void {}\n');
    await updateSourceIndex(root, { index });
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    write('packages/b/src/index.ts', "import { see } from 'a';\nexport const b = see + 1;\n");
    await updateSourceIndex(root, { index });
    forget();

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(await published('renamed')).toMatchObject({ at: 'packages/a/src/deep.ts', declared: 'deep' });
    expect(await published('whole')).toMatchObject({ at: 'packages/a/src/deep.ts', declared: 'default' });
    expect(await published('ns')).toMatchObject({ kind: 'namespace-object' });
  });

  it('refreshes from the index when the export that moved is one nothing publishes', async () => {
    write('packages/a/src/inner.ts', 'export const inner = 1;\n');
    await updateSourceIndex(root, { index });
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    write('packages/a/src/inner.ts', '// one\nexport const inner = 1;\n');
    await updateSourceIndex(root, { index });
    forget();

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect((await readWorkspaceSnapshot(root, { index })).exported.find((row) => row.name === 'inner')?.line).toBe(2);
  });

  it('publishes the time its caller began reading, when nothing was published before', async () => {
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(await publishedReadStart()).toBe(BEGAN);
  });

  it('publishes the time its caller began reading, when it publishes over a value', async () => {
    await publishWorkspaceFromIndex(root, { index, readStartedAt: new Date().toISOString() });
    write('packages/b/src/index.ts', "import { see } from 'a';\nexport const b = see + 1;\n");
    await updateSourceIndex(root, { index });
    forget();

    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(await publishedReadStart()).toBe(BEGAN);
  });

  it('writes the export rows a read writes, whichever way each export binds', async () => {
    write('packages/a/src/declared.ts', 'export const see = 1;\nexport type Kind = string;\nexport const Kind = 2;\nconst kept = 3;\nexport { kept as renamed };\n');
    write('packages/a/src/named-default.ts', 'export default function named(): void {}\n');
    write('packages/a/src/anonymous-default.ts', 'export default 42;\n');
    write('packages/a/src/default-binding.ts', 'const held = 1;\nexport default held;\n');
    write('packages/a/src/passes.ts', "import { see } from './declared.js';\nimport * as whole from './declared.js';\nexport { see, whole };\nexport { see as seen };\n");
    write('packages/a/src/from.ts', "export { see } from './declared.js';\nexport { see as other } from './declared.js';\nexport * as ns from './declared.js';\nexport * from './declared.js';\n");
    await updateSourceIndex(root, { index });

    const rows = async () => (await readWorkspaceSnapshot(root, { index })).exported
      .toSorted((a, b) => codeUnitOrder(a.at, b.at) || a.line - b.line || codeUnitOrder(a.name, b.name));
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });
    const first = await rows();
    await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN });

    expect(first.find((row) => row.name === 'renamed')?.bound).toBe('kept');
    expect(await rows()).toEqual(first);
  });
  it('publishes nothing when the index is removed before the questions are read from it', async () => {
    const progress = (line: string): void => { if (line.includes('publishing the questions')) rmSync(index, { force: true }); };

    expect(await publishWorkspaceFromIndex(root, { index, readStartedAt: BEGAN, progress })).toBeUndefined();
    expect(await publishedGeneration(root, index)).toBeUndefined();
  });

  it('gives a read of its own no value when there is no index', async () => {
    rmSync(index);
    const { offerings, targets } = help.readWorkspaceManifests(root, { tolerant: true });

    expect(await publishHelp({ workspace: root, root, offerings, targets, index, own: index, readStartedAt: BEGAN })).toBeUndefined();
  });
});
