import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installDiff, installDiffOfPatch, installDiffs, installedDepends, patchPreimages, type DiffPoint } from './installed.js';

/**
 * Reading the install at two revisions.
 *
 * The cases are the ones a file diff cannot tell apart. A lockfile that changed
 * and installed nothing, a lockfile that changed and moved one package, and a
 * lockfile this cannot read at all look identical in `git diff --name-only`,
 * and the first two must go opposite ways while the third goes loudly.
 */

const BEFORE = `# yarn lockfile v1


lodash@^4.17.21:
  version "4.17.21"
  resolved "https://registry.yarnpkg.com/lodash/-/lodash-4.17.21.tgz#abc"
  integrity sha512-aaa

jsdom@^24.0.0:
  version "24.1.0"
  resolved "https://registry.yarnpkg.com/jsdom/-/jsdom-24.1.0.tgz#def"
  integrity sha512-bbb
`;

/** The same install with one package moved, and nothing else touched. */
const BUMPED = BEFORE.replace('4.17.21"\n  resolved', '4.17.22"\n  resolved');

/** The same install written differently — a comment, as a workspace bump would be. */
const REWRITTEN = BEFORE.replace('# yarn lockfile v1', '# yarn lockfile v1\n# regenerated');

async function repository(lockfile: string): Promise<string> {
  const at = await mkdtemp(join(tmpdir(), 'va-install-'));
  await writeFile(join(at, 'yarn.lock'), lockfile, 'utf8');
  return at;
}

function pointAt(repo: string, before: string | undefined): DiffPoint {
  return { repository: repo, base: 'abc1234', at: async () => before };
}

describe('what a diff did to the install', () => {
  it('names the package whose resolution moved, and no other', async () => {
    const at = await repository(BUMPED);
    const diff = await installDiff(pointAt(at, BEFORE), [], at);

    expect(diff).toEqual({ lockfile: 'yarn.lock', packages: ['lodash'], manifests: ['yarn.lock', 'package.json'], moved: [] });
  });

  it('names nothing when the file was rewritten and the install is the same', async () => {
    const at = await repository(REWRITTEN);
    const diff = await installDiff(pointAt(at, BEFORE), [], at);

    // The reason the lockfile is a source and never a changed path. Read as a
    // changed file this diff repaints the suite; read as an install it is
    // nothing at all.
    expect(diff).toEqual({ lockfile: 'yarn.lock', packages: [], manifests: ['yarn.lock', 'package.json'], moved: [] });
  });

  it('claims the manifests either way, so they are not counted twice', async () => {
    const at = await repository(BUMPED);
    const diff = await installDiff(pointAt(at, BEFORE), [], at);

    // `package.json` is claimed by the reading rather than by the reader: a
    // range is a request, and the lockfile is where it was answered.
    expect(diff && 'manifests' in diff && diff.manifests).toContain('package.json');
  });

  it('refuses, in a sentence, when the lockfile changed and cannot be read', async () => {
    const at = await repository('__metadata:\n  version: 3\n');
    const diff = await installDiff(pointAt(at, BEFORE), [], at);

    expect(diff && 'whole' in diff && diff.whole).toContain('could not read it');
    expect(diff && 'whole' in diff && diff.whole).toContain('__metadata.version 3');
  });

  it('refuses when the base revision had no lockfile, because nothing bounds the change', async () => {
    const at = await repository(BEFORE);
    const diff = await installDiff(pointAt(at, undefined), [], at);

    expect(diff && 'whole' in diff && diff.whole).toContain('no install to compare');
  });

  it('answers nothing at all when there is no lockfile to read', async () => {
    const at = await mkdtemp(join(tmpdir(), 'va-install-'));
    // Not a refusal. A tree with no recorded install has no diff of one, so no
    // seed is missing and nothing is owed a widening.
    expect(await installDiff(pointAt(at, BEFORE), [], at)).toBeUndefined();
  });

  it('refuses when the revision could not be resolved, because a lockfile is here and nothing says what it was', async () => {
    const at = await repository(BEFORE);
    const diff = await installDiff(undefined, [], at);

    expect(diff && 'whole' in diff && diff.whole).toContain('from a commit git could not resolve here');
  });

  it('names the commit the lockfile was missing at', async () => {
    const at = await repository(BEFORE);
    const diff = await installDiff(pointAt(at, undefined), [], at);

    expect(diff && 'whole' in diff && diff.whole).toContain('not in the tree at abc1234, where this install is compared from');
  });

  it('reads the working tree once, however many commits it is compared from', async () => {
    const at = await repository(BUMPED);
    const [bumped, same, missing] = await installDiffs(
      [
        { point: pointAt(at, BEFORE), changed: [] },
        { point: pointAt(at, BUMPED), changed: [] },
        { point: undefined, changed: [] },
      ],
      at,
    );

    expect(bumped).toEqual({ lockfile: 'yarn.lock', packages: ['lodash'], manifests: ['yarn.lock', 'package.json'], moved: [] });
    expect(same).toEqual({ lockfile: 'yarn.lock', packages: [], manifests: ['yarn.lock', 'package.json'], moved: [] });
    expect(missing && 'whole' in missing).toBe(true);
  });
});

/**
 * A `package.json` the install only half reads.
 *
 * The lockfile is byte-identical in every case here, so the install moved
 * nothing — and the three diffs still go different ways, because `exports`
 * decides which file an importer of the package loads and `scripts` decides
 * nothing any module sees.
 */
describe('which changed manifests the install does not speak for', () => {
  const MANIFEST = {
    name: '@acme/ds',
    version: '1.0.0',
    exports: { '.': './dist/index.js' },
    scripts: { build: 'tsc' },
    dependencies: { lodash: '^4.17.21' },
  };
  const text = (manifest: object): string => `${JSON.stringify(manifest, null, 2)}\n`;

  async function workspace(after: object): Promise<string> {
    const at = await repository(BEFORE);
    await mkdir(join(at, 'packages/ds'), { recursive: true });
    await writeFile(join(at, 'packages/ds/package.json'), text(after), 'utf8');
    return at;
  }

  function pointWith(repo: string, files: Readonly<Record<string, string>>): DiffPoint {
    return { repository: repo, base: 'abc1234', at: async (path) => files[path] };
  }

  const at = (repo: string) => pointWith(repo, { 'yarn.lock': BEFORE, 'packages/ds/package.json': text(MANIFEST) });

  it('carries a manifest whose `exports` moved, though the install did not', async () => {
    const repo = await workspace({ ...MANIFEST, exports: { '.': './src/index.ts' } });
    const diff = await installDiff(at(repo), ['packages/ds/package.json'], repo);

    expect(diff).toEqual({ lockfile: 'yarn.lock', packages: [], manifests: ['yarn.lock', 'package.json'], moved: ['packages/ds/package.json'] });
  });

  it('sets aside a manifest whose change is a script and a dependency range', async () => {
    const repo = await workspace({ ...MANIFEST, scripts: { build: 'tsc -b' }, dependencies: { lodash: '^4.17.22' } });
    const diff = await installDiff(at(repo), ['packages/ds/package.json'], repo);

    expect(diff).toEqual({ lockfile: 'yarn.lock', packages: [], manifests: ['yarn.lock', 'package.json'], moved: [] });
  });

  // A manifest's `type` is not the lockfile's business, so a patch that moves
  // it leaves the lockfile alone, and the move is still read off the patch.
  it('carries a manifest a handed-in patch moved, though it left every lockfile alone', async () => {
    const repo = await workspace(MANIFEST);
    const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
    await writeFile(join(repo, 'packages/ds/package.json'), text({ ...MANIFEST, type: 'module' }), 'utf8');

    expect(await installDiffOfPatch(git('diff'), repo)).toEqual({ packages: [], manifests: ['package.json'], moved: ['packages/ds/package.json'] });
  });

  // Each uncommitted end stands alone: a manifest gone from disk since the
  // patch was taken costs its own after end, not every other one's.
  it('reads a patched manifest whose neighbour is gone from disk', async () => {
    const repo = await workspace(MANIFEST);
    await mkdir(join(repo, 'packages/ui'), { recursive: true });
    await writeFile(join(repo, 'packages/ui/package.json'), text({ name: 'ui' }), 'utf8');
    const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
    await writeFile(join(repo, 'packages/ds/package.json'), text({ ...MANIFEST, scripts: { build: 'tsc -b' } }), 'utf8');
    await writeFile(join(repo, 'packages/ui/package.json'), text({ name: 'ui', type: 'module' }), 'utf8');
    const patch = git('diff');
    await rm(join(repo, 'packages/ui/package.json'));

    // `ds` moved only a script, so it is read and set aside; `ui` has no after end to read.
    expect(await installDiffOfPatch(patch, repo)).toEqual({ packages: [], manifests: ['package.json'], moved: ['packages/ui/package.json'] });
  });

  it('answers for a patch read from below the top of the checkout', async () => {
    const repo = await workspace(MANIFEST);
    const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
    await writeFile(join(repo, 'packages/ds/package.json'), text({ ...MANIFEST, type: 'module' }), 'utf8');

    // Read from `packages`, the patch's paths name nothing under it, so no after end is found.
    expect(await installDiffOfPatch(git('diff'), join(repo, 'packages'))).toEqual({
      packages: [],
      manifests: ['package.json'],
      moved: ['packages/ds/package.json'],
    });
  });

  it('carries a manifest the base did not have, since it makes a package', async () => {
    const repo = await workspace(MANIFEST);
    const diff = await installDiff(pointWith(repo, { 'yarn.lock': BEFORE }), ['packages/ds/package.json'], repo);

    expect(diff && 'moved' in diff && diff.moved).toEqual(['packages/ds/package.json']);
  });
});

describe('the package edges the install contributes to the graph', () => {
  it('is what one package rests on, as pairs the graph reads left to right', async () => {
    const at = await repository(`# yarn lockfile v1


jest-environment-jsdom@^29.0.0:
  version "29.7.0"
  resolved "https://registry.yarnpkg.com/x/-/x-29.7.0.tgz#a"
  integrity sha512-a
  dependencies:
    jsdom "^20.0.0"

jsdom@^20.0.0:
  version "20.0.3"
  resolved "https://registry.yarnpkg.com/jsdom/-/jsdom-20.0.3.tgz#b"
  integrity sha512-b
`);

    // The chain the whole feature was asked for: a `jsdom` bump reaches the
    // jest environment that rests on it, which reaches the config that wires
    // it in.
    expect(await installedDepends(at)).toEqual([['jest-environment-jsdom', 'jsdom']]);
  });

  it('is empty, not a refusal, where what is named like a lockfile cannot be read', async () => {
    const at = await mkdtemp(join(tmpdir(), 'va-depends-'));
    await mkdir(join(at, 'yarn.lock'));
    expect(await installedDepends(at)).toEqual([]);
  });

  it('is empty, not a refusal, where there is no install to read', async () => {
    const at = await mkdtemp(join(tmpdir(), 'va-install-'));
    expect(await installedDepends(at)).toEqual([]);
  });
});

describe('the text a patch names before it', () => {
  // Git leaves a directory outside any repository before reading its stdin, and
  // a pipe it closed on more ids than the pipe holds is that failure, not a crash.
  it('is empty outside a repository, however many blobs the patch names', async () => {
    const away = await mkdtemp(join(tmpdir(), 'va-no-repo-'));
    const id = (at: number) => at.toString(16).padStart(40, '1');
    const patch = Array.from({ length: 20_000 }, (_, at) => `diff --git a/f${at} b/f${at}\nindex ${id(at)}..${id(at + 1)} 100644\n`).join('');

    expect(await patchPreimages(patch, away)).toEqual(new Map());
  });
});
