import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import type { Digest } from '@variance-authority/core/format';
import type { FileRecord } from '@variance-authority/core/relate';
import { memoryRecordCache, treeShapeOf, type RecordCache, type TreeShape } from './reuse.js';
import { scanRelations } from './test-support/scan.js';
import { directoriesOf } from './witness.js';

/**
 * Reusing an edge is the one saving here that can be *wrong*.
 *
 * A stale parse is impossible — the digest is the key. A stale record is not: the
 * bytes of a file say nothing about which files sit around it, so a record whose
 * digest still matches can describe a resolution that no longer happens. Every
 * test below is a repository that moved without the reused file moving, and the
 * assertion is always that the second scan agrees with a scan that remembered
 * nothing.
 */

const run = promisify(execFile);

const A: Digest = 'git:1111111111111111111111111111111111111111';
const B: Digest = 'git:2222222222222222222222222222222222222222';

const RECORD: FileRecord = {
  file: 'src/Button.tsx',
  digest: A,
  edges: [{ to: 'src/button.css', kind: 'asset' }],
};

/** The directories `RECORD` could have been answered from. */
const WITNESSES = ['src'];

function tree(entries: readonly (readonly [string, Digest])[]): ReadonlyMap<string, Digest> {
  return new Map(entries);
}

/** A tree shape stated directly, so a test can move one half of it at a time. */
function shape(paths: readonly string[], config: Digest = A): TreeShape {
  return { config, directories: directoriesOf(paths) };
}

const HERE = shape(['package.json', 'src/Button.tsx', 'src/button.css']);

const made: string[] = [];

afterAll(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});

describe('naming the shape of a tree', () => {
  const root = '/repo';
  const files = tree([
    ['package.json', A],
    ['src/Button.tsx', A],
    ['src/button.css', B],
  ]);

  const shapeOf = async (
    digests: ReadonlyMap<string, Digest>,
    options?: Parameters<typeof treeShapeOf>[0]['options'],
  ): Promise<TreeShape> =>
    (await treeShapeOf({ root, digests, ...(options === undefined ? {} : { options }) })).shape;

  it('answers the same for the same tree, whatever order it arrived in', async () => {
    const shuffled = tree([
      ['src/button.css', B],
      ['package.json', A],
      ['src/Button.tsx', A],
    ]);

    expect(await shapeOf(shuffled)).toEqual(await shapeOf(files));
  });

  it('moves one directory when a path appears, and leaves the configuration alone', async () => {
    const added = tree([...files, ['src/Button.module.css', A]]);
    const after = await shapeOf(added);
    const before = await shapeOf(files);

    // `./button` finds `button.css` only while nothing else beside it answers to
    // that name — without one byte of the importing file changing. What is new
    // here is the bound: the question is asked of `src`, not of the repository,
    // so a file appearing under `docs/` costs a record under `src/` nothing.
    expect(after.config).toBe(before.config);
    expect(after.directories.get('src')).not.toBe(before.directories.get('src'));
    expect(after.directories.get('')).toBe(before.directories.get(''));
  });

  it('keeps the configuration when a file that decides resolution is edited', async () => {
    const edited = tree([...files].map(([path, digest]) =>
      path === 'package.json' ? ([path, B] as const) : ([path, digest] as const),
    ));

    // A configuration file is a file (#1523): its edit reaches the imports that
    // use it through the source edits that come with it, and no other record.
    expect((await shapeOf(edited)).config).toBe((await shapeOf(files)).config);
  });

  it('holds still entirely when a source file is edited', async () => {
    const edited = tree([...files].map(([path, digest]) =>
      path === 'src/Button.tsx' ? ([path, B] as const) : ([path, digest] as const),
    ));

    // The division of labour: this names the tree, the file's own digest names
    // the file. Folding content into the shape would throw away every record in
    // the repository on every edit, which is the cost this exists to avoid.
    expect(await shapeOf(edited)).toEqual(await shapeOf(files));
  });

  it('moves when resolution is configured differently', async () => {
    const before = await shapeOf(files);

    expect((await shapeOf(files, { conditionNames: ['import'] })).config).not.toBe(before.config);
    expect((await shapeOf(files, { tsconfig: 'tsconfig.build.json' })).config).not.toBe(before.config);
    expect((await shapeOf(files, { tsconfig: false })).config).not.toBe(before.config);
    // Named from the checkout, so a worktree laid out alike keeps the digest.
    expect((await shapeOf(files, { tsconfig: `${root}/tsconfig.build.json` })).config)
      .toBe((await shapeOf(files, { tsconfig: 'tsconfig.build.json' })).config);
    // A declined record names its bytes, so a raised limit has to let it go.
    expect((await shapeOf(files, { largestFile: 8 })).config).not.toBe(before.config);
  });

  it('keeps the configuration when the config the caller names is edited', async () => {
    const at = await mkdtemp(join(tmpdir(), 'variance-reuse-named-'));
    made.push(at);
    await mkdir(join(at, 'config'));
    const held = tree([['package.json', A], ['src/Button.tsx', A]]);
    const named = async (): Promise<Digest> =>
      (await treeShapeOf({ root: at, digests: held, options: { tsconfig: join(at, 'config/aliases.json') } })).shape.config;

    await writeFile(join(at, 'config/aliases.json'), '{ "compilerOptions": { "paths": { "@/*": ["src/*"] } } }');
    const before = await named();
    await writeFile(join(at, 'config/aliases.json'), '{ "compilerOptions": { "paths": { "@/*": ["lib/*"] } } }');

    expect(await named()).toBe(before);
  });

  it('keeps the configuration when a configuration cannot be read and a path appears', async () => {
    const at = await mkdtemp(join(tmpdir(), 'variance-reuse-'));
    made.push(at);
    await writeFile(join(at, 'tsconfig.json'), '{ this is not JSON', 'utf8');

    const held = tree([['tsconfig.json', A], ['src/Button.tsx', A]]);
    const added = tree([...held, ['docs/page.md', B]]);
    const shapes = async (digests: ReadonlyMap<string, Digest>): Promise<TreeShape> =>
      (await treeShapeOf({ root: at, digests })).shape;

    // A `tsconfig` that cannot be read declares no alias, and rebuilds nothing
    // beyond its own record: a new path moves only the directory that holds it.
    expect((await shapes(added)).config).toBe((await shapes(held)).config);
  });
});

describe('the record cache in memory', () => {
  it('answers only for the bytes the record was built from', () => {
    const cache = memoryRecordCache();
    cache.under(HERE);
    cache.set(RECORD, WITNESSES);

    expect(cache.get('src/Button.tsx', A)).toEqual(RECORD);
    expect(cache.get('src/Button.tsx', B)).toBeUndefined();
  });

  it('forgets everything when the configuration moves', () => {
    const cache = memoryRecordCache();
    cache.under(HERE);
    cache.set(RECORD, WITNESSES);
    cache.under({ ...HERE, config: B });

    expect(cache.get('src/Button.tsx', A)).toBeUndefined();
  });

  it('forgets a record whose witness moved', () => {
    const cache = memoryRecordCache();
    cache.under(HERE);
    cache.set(RECORD, WITNESSES);
    cache.under(shape(['package.json', 'src/Button.tsx', 'src/button.css', 'src/button.tsx']));

    expect(cache.get('src/Button.tsx', A)).toBeUndefined();
  });

  it('keeps a record whose witnesses did not move', () => {
    const cache = memoryRecordCache();
    cache.under(HERE);
    cache.set(RECORD, WITNESSES);
    cache.under(shape(['package.json', 'src/Button.tsx', 'src/button.css', 'docs/page.md']));

    // The demand this whole change answers. A hundred pull requests an hour land
    // a hundred files somewhere, and a record that never asked a question about
    // where they landed is still the record it was.
    expect(cache.get('src/Button.tsx', A)).toEqual(RECORD);
  });

  it('does not remember a record that names no bytes', () => {
    const cache = memoryRecordCache();
    cache.under(HERE);
    cache.set({ file: 'src/legacy.js', unknown: 'could not be read' }, []);

    expect(cache.get('src/legacy.js', A)).toBeUndefined();
  });
});

describe('a scan that remembers the last one', () => {
  async function repository(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'variance-reuse-'));
    made.push(root);

    await write(root, 'package.json', '{ "name": "fixture", "type": "module" }');
    await write(root, 'src/Button.tsx', "import './later.js';\nexport function Button() {}\n");
    await write(root, 'src/Clock.tsx', "import { now } from './time.js';\nexport const Clock = now;\n");
    await write(root, 'src/time.ts', 'export const now = 1;\n');

    await git(root, ['init', '--quiet']);
    await git(root, ['add', '-A']);
    await git(root, ['commit', '--quiet', '-m', 'one']);

    return root;
  }

  it('answers exactly what a scan with no memory answers', async () => {
    const root = await repository();
    const reuse = memoryRecordCache();

    await scanRelations({ root, dirs: ['src'], reuse });
    const remembered = await scanRelations({ root, dirs: ['src'], reuse });
    const fresh = await scanRelations({ root, dirs: ['src'] });

    expect(JSON.stringify(remembered)).toBe(JSON.stringify(fresh));
  });

  it('re-reads a file whose contents moved', async () => {
    const root = await repository();
    const reuse = memoryRecordCache();
    await scanRelations({ root, dirs: ['src'], reuse });

    await write(root, 'src/Clock.tsx', 'export const Clock = 1;\n');
    const records = await scanRelations({ root, dirs: ['src'], reuse });

    expect(records.find((record) => record.file === 'src/Clock.tsx')?.edges).toBeUndefined();
  });

  it('keeps a file it declined for its size under the same limit, and lets it go when the limit moves either way', async () => {
    const root = await repository();
    const { adopt: _whole, ...memory } = memoryRecordCache();
    const built: string[] = [];
    const reuse: RecordCache = { ...memory, set(record, witnesses, targets) { built.push(record.file); memory.set(record, witnesses, targets); } };
    const clock = async (largestFile?: number): Promise<FileRecord | undefined> => {
      built.length = 0;
      const records = await scanRelations({ root, dirs: ['src'], reuse, ...(largestFile === undefined ? {} : { largestFile }) });
      return records.find((record) => record.file === 'src/Clock.tsx');
    };

    // `Clock.tsx` is 59 bytes, over a limit of 40.
    expect((await clock(40))?.unknown).toContain('over the 40 this scan opens');
    expect(await clock(40)).toMatchObject({ unknown: expect.stringContaining('over the 40') });
    expect(built).toEqual([]);
    expect((await clock())?.edges).toEqual([{ to: 'src/time.ts', kind: 'imports' }]);
    expect(built).toContain('src/Clock.tsx');
    expect((await clock(40))?.unknown).toContain('over the 40 this scan opens');
    expect(built).toContain('src/Clock.tsx');
  });

  it.each([
    ['src/Clock.tsx', "import 'fixture/dual';", '.', 'runtime/value.js', 'imports'],
    ['src/theme.scss', "@use 'sheet/sheet';", 'packages/sheet', 'runtime/theme.scss', 'asset'],
    ['src/Clock.tsx', "import 'fixture/alternate';", '.', 'runtime/alternate.js', 'imports'],
  ] as const)('restores the ordinary target of %s %s when it returns in another directory', async (importer, statement, provider, entry, kind) => {
    const root = await realpath(await repository());
    await write(root, join(provider, 'package.json'), JSON.stringify({
      name: provider === '.' ? 'fixture' : 'sheet',
      exports: {
        './dual': { source: './types.d.ts', import: './runtime/value.js' },
        './sheet': { source: './types.d.ts', import: './runtime/theme.scss' },
        './alternate': { source: './preferred/value.js', import: './runtime/alternate.js' },
      },
    }));
    if (provider !== '.') {
      await write(root, 'package.json', JSON.stringify({ name: 'fixture', type: 'module', workspaces: ['packages/*'] }));
      await mkdir(join(root, 'node_modules'));
      await symlink(join(root, provider), join(root, 'node_modules/sheet'), 'dir');
    }
    await write(root, 'tsconfig.json', JSON.stringify({ compilerOptions: { paths: { 'fixture/alternate': ['./types.d.ts'] } } }));
    await write(root, join(provider, 'types.d.ts'), 'export interface Value {}');
    await write(root, importer, statement);
    await write(root, join(provider, 'runtime/marker.js'), 'export {};');
    await write(root, 'preferred/marker.js', 'export {};');
    const target = join(provider, entry);
    const implementation = target.endsWith('.scss') ? '.theme {}' : 'export const value = 1;';
    await write(root, target, implementation);
    const reuse = memoryRecordCache();
    const tsconfig = entry === 'runtime/alternate.js' ? join(root, 'tsconfig.json') : undefined;
    const scan = async () => (await scanRelations({ root, dirs: ['src'], reuse, tsconfig }))
      .find((record) => record.file === importer)?.edges;
    const edge = [{ to: target, kind }];
    expect(await scan()).toEqual(edge);
    await unlink(join(root, target));
    expect(await scan()).toBeUndefined();
    await write(root, target, implementation);
    expect(await scan()).toEqual(edge);
    if (entry === 'runtime/alternate.js') {
      await write(root, 'preferred/value.js', implementation);
      expect(await scan()).toEqual([{ to: 'preferred/value.js', kind }]);
    }
  });

  it.each([
    ['src/Clock.tsx', "import 'fixture/value';", 'js', 'imports'],
    ['src/theme.scss', "@use 'fixture/value';", 'scss', 'asset'],
  ] as const)('prefers the ordinary %s target as it appears and disappears after a root fallback', async (file, statement, extension, kind) => {
    const root = await realpath(await repository());
    const ordinary = `runtime/value.${extension}`;
    const conditional = `source/value.${extension}`;
    await write(root, 'package.json', JSON.stringify({ name: 'fixture', exports: {
      './value': { workspace: `./${conditional}`, import: `./${ordinary}` },
    } }));
    const mapped = `mapped/value.${extension}`;
    await write(root, 'tsconfig.json', JSON.stringify({ compilerOptions: {
      customConditions: ['workspace'], paths: { 'fixture/value': [`./${mapped}`] },
    } }));
    await write(root, file, statement);
    await write(root, mapped, '');
    await write(root, 'runtime/marker.js', '');
    await write(root, 'source/marker.js', '');
    const reuse = memoryRecordCache();
    const scan = async () => (await scanRelations({ root, dirs: ['src'], reuse })).find((row) => row.file === file)?.edges;
    expect(await scan()).toEqual([{ to: mapped, kind }]);
    await write(root, conditional, '');
    expect(await scan()).toEqual([{ to: conditional, kind }]);
    await write(root, ordinary, '');
    expect(await scan()).toEqual([{ to: ordinary, kind }]);
    await unlink(join(root, ordinary));
    expect(await scan()).toEqual([{ to: conditional, kind }]);
    await unlink(join(root, conditional));
    expect(await scan()).toEqual([{ to: mapped, kind }]);
  });

  it('re-resolves an ordinary package import when its missing target appears', async () => {
    const root = await repository();
    await write(root, 'package.json', JSON.stringify({ imports: { '#implementation': { import: './providers/impl.js', default: './other/value.js' } } }));
    await write(root, 'tsconfig.json', '{}');
    await write(root, 'src/Clock.tsx', "import '#implementation';");
    await write(root, 'providers/marker.js', '');
    await write(root, 'other/value.js', '');
    const reuse = memoryRecordCache();
    const edge = async (cache?: RecordCache) => (await scanRelations({ root, dirs: ['src'], reuse: cache }))
      .find((record) => record.file === 'src/Clock.tsx')?.edges;
    expect(await edge(reuse)).toBeUndefined();
    await write(root, 'providers/impl.js', '');
    expect(await edge()).toEqual([{ to: 'providers/impl.js', kind: 'imports' }]);
    expect(await edge(reuse)).toEqual([{ to: 'providers/impl.js', kind: 'imports' }]);
  });

  it('re-resolves an emitted package target when its source appears', async () => {
    const root = await realpath(await repository());
    await write(root, 'package.json', JSON.stringify({ name: 'fixture', exports: {
      '.': { source: './types.d.ts', import: './dist/feature/entry.js', default: './fallback.js' },
    } }));
    await write(root, 'tsconfig.json', JSON.stringify({ compilerOptions: { rootDir: './src', outDir: './dist' } }));
    await write(root, 'src/Clock.tsx', "import 'fixture';");
    await write(root, 'types.d.ts', '');
    await write(root, 'fallback.js', '');
    await write(root, 'src/feature/keep.ts', '');
    const reuse = memoryRecordCache();
    const edge = async (cache?: RecordCache) => (await scanRelations({ root, dirs: ['src'], reuse: cache }))
      .find((record) => record.file === 'src/Clock.tsx')?.edges;
    expect(await edge(reuse)).toEqual([{ to: 'fallback.js', kind: 'imports' }]);
    await write(root, 'src/feature/entry.ts', '');
    const expected = [{ to: 'src/feature/entry.ts', kind: 'imports' }];
    expect(await edge()).toEqual(expected);
    expect(await edge(reuse)).toEqual(expected);
  });

  it('restores a preferred package main field after a successful ordinary or root-conditional lookup', async () => {
    const root = await realpath(await repository());
    await write(root, 'package.json', JSON.stringify({ workspaces: ['packages/*'], imports: { '#provider': { workspace: 'provider', import: './ordinary/missing.js' } } }));
    await write(root, 'ordinary/marker.js', '');
    await write(root, 'tsconfig.json', '{"compilerOptions":{"customConditions":["workspace"]}}');
    await write(root, 'packages/provider/package.json', '{"name":"provider","source":"./preferred/value.js","main":"./legacy/value.js"}');
    await write(root, 'packages/provider/preferred/marker.js', '');
    await write(root, 'packages/provider/legacy/value.js', '');
    await mkdir(join(root, 'node_modules'));
    await symlink(join(root, 'packages/provider'), join(root, 'node_modules/provider'), 'dir');
    await write(root, 'src/Clock.tsx', "import '#provider';");
    await write(root, 'src/Direct.ts', "import 'provider';");
    const reuse = memoryRecordCache();
    const targets = async (cache?: RecordCache) => {
      const rows = await scanRelations({ root, dirs: ['src'], reuse: cache });
      return ['src/Clock.tsx', 'src/Direct.ts'].map((file) => rows.find((row) => row.file === file)?.edges?.[0]?.to);
    };
    const first = 'packages/provider/legacy/value.js';
    const preferred = 'packages/provider/preferred/value.js';
    expect(await targets(reuse)).toEqual([first, first]);
    await write(root, preferred, '');
    expect(await targets()).toEqual([preferred, preferred]);
    expect(await targets(reuse)).toEqual([preferred, preferred]);
  });

  it('re-resolves a file that did not move, when a file it names appears', async () => {
    const root = await repository();
    const reuse = memoryRecordCache();

    const before = await scanRelations({ root, dirs: ['src'], reuse });
    // `./later.js` resolves to nothing, so `Button.tsx` is recorded unknown.
    expect(before.find((record) => record.file === 'src/Button.tsx')?.unknown).toContain('./later');

    await write(root, 'src/later.ts', 'export const later = 1;\n');
    const after = await scanRelations({ root, dirs: ['src'], reuse });

    // The whole soundness argument in one assertion. Not one byte of
    // `Button.tsx` changed; its edges did. A cache keyed on content alone would
    // hand back the unknown record forever, and the file that appeared would have
    // no dependents in any run after this one.
    const button = after.find((record) => record.file === 'src/Button.tsx');
    expect(button?.unknown).toBeUndefined();
    expect(button?.edges).toEqual([{ to: 'src/later.ts', kind: 'imports' }]);
  });

  it.each([
    ['paths', { paths: { '@alias/*': ['preferred/*', 'mapped/*'] } }, 'mapped'],
    ['baseUrl fallback', { baseUrl: 'base', paths: { '@alias/*': ['missing/*'] } }, 'base/@alias'],
    ['stylesheet fallback', { paths: { '@alias/*': ['mapped/*'] } }, 'mapped'],
  ] as const)('re-resolves a missing %s target under automatic and named projects', async (name, compilerOptions, target) => {
    const root = await realpath(await repository());
    const importer = name === 'stylesheet fallback' ? 'src/theme.scss' : 'src/Clock.tsx';
    await write(root, 'tsconfig.json', JSON.stringify({ compilerOptions, files: [importer] }));
    await write(root, importer, name === 'stylesheet fallback' ? '@use "@alias/later";\n' : 'import "@alias/later";\n');
    await write(root, `${target}/marker.ts`, 'export const marker = 1;\n');
    for (const tsconfig of [undefined, join(root, 'tsconfig.json')]) {
      const reuse = memoryRecordCache();
      const edges = async (cache?: RecordCache) => (await scanRelations({ root, dirs: ['src'], reuse: cache, tsconfig }))
        .find((record) => record.file === importer)?.edges;
      expect(await edges(reuse)).toBeUndefined();
      const to = `${target}/later.ts`;
      await write(root, to, 'export const later = 1;\n');
      const expected = tsconfig === undefined && name === 'baseUrl fallback'
        ? undefined : [{ to, kind: name === 'stylesheet fallback' ? 'asset' : 'imports' }];
      expect(await edges()).toEqual(expected);
      expect(await edges(reuse)).toEqual(expected);
      if (name === 'paths') {
        const preferred = 'preferred/later.ts';
        await write(root, preferred, '');
        expect(await edges(reuse)).toEqual([{ to: preferred, kind: 'imports' }]);
        await unlink(join(root, preferred));
        expect(await edges(reuse)).toEqual(expected);
      }
      await unlink(join(root, to));
      expect(await edges(reuse)).toBeUndefined();
    }
  });

  it('re-resolves a file that did not move, when a file it names is deleted', async () => {
    const root = await repository();
    const reuse = memoryRecordCache();
    await scanRelations({ root, dirs: ['src'], reuse });

    await unlink(join(root, 'src/time.ts'));
    const records = await scanRelations({ root, dirs: ['src'], reuse });

    const clock = records.find((record) => record.file === 'src/Clock.tsx');
    expect(clock?.edges).toBeUndefined();
    expect(clock?.unknown).toContain('./time.js');
  });

  it('reuses nothing when it was told not to trust digests', async () => {
    const root = await repository();
    const reuse = memoryRecordCache();

    await scanRelations({ root, dirs: ['src'], reuse, digests: false });
    await write(root, 'src/later.ts', 'export const later = 1;\n');
    const records = await scanRelations({ root, dirs: ['src'], reuse, digests: false });

    // `digests: false` is the escape hatch, and it has to close the whole
    // mechanism rather than half of it: a record kept under no layout at all
    // could never be checked against anything.
    expect(records.find((record) => record.file === 'src/Button.tsx')?.edges).toEqual([
      { to: 'src/later.ts', kind: 'imports' },
    ]);
  });
});

async function git(root: string, args: readonly string[]): Promise<void> {
  await run('git', ['-c', 'user.email=test@example.test', '-c', 'user.name=Test', ...args], {
    cwd: root,
  });
}

async function write(root: string, file: string, contents: string): Promise<void> {
  const path = join(root, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents, 'utf8');
}
