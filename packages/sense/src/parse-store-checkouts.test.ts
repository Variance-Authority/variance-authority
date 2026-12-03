import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { keyFor, parseWay } from './files.js';
import { parseStoresFor } from './parse-store.js';
import { updateSourceIndex } from './published.js';
import { realPath } from './resolve.js';
import { openSourceIndexFile } from './source-index-file.js';
import { sourceIndexPath } from './source-index.js';
import { CACHE_VARIABLE } from './test-selection/cache-layers.js';
import { signedBlobs } from './test-support/parse-store-fixture.js';

/**
 * Which checkouts one parse store answers: a worktree reads its primary
 * checkout's store from wherever in it a scan starts, and a checkout never
 * takes a parse of bytes other than the ones it reads.
 */
describe('the checkouts a parse store answers', () => {
  const made: string[] = [];
  const before = process.env[CACHE_VARIABLE];

  afterEach(() => {
    if (before === undefined) delete process.env[CACHE_VARIABLE];
    else process.env[CACHE_VARIABLE] = before;
  });

  afterAll(async () => {
    for (const path of made) await rm(path, { recursive: true, force: true });
  });

  async function temporary(prefix: string): Promise<string> {
    const path = realPath(await mkdtemp(join(tmpdir(), prefix)));
    made.push(path);
    return path;
  }

  async function write(root: string, file: string, text: string): Promise<void> {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  }

  function git(root: string, ...args: string[]): void {
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, stdio: 'ignore' });
  }

  async function records(root: string): Promise<string> {
    const file = await openSourceIndexFile(sourceIndexPath(root));
    const sorted = (entries: Iterable<[string, unknown]>) => [...entries].sort((left, right) => (left[0] < right[0] ? -1 : 1));
    return JSON.stringify([sorted(file.stored.records), sorted(file.stored.parses)]);
  }

  /** A workspace whose package `a` holds an `entry.ts` importing `./<target>.js`, committed through `setup`. */
  async function checkout(target: string, setup: (root: string) => Promise<void> = async () => {}): Promise<string> {
    const root = await temporary('variance-parse-store-checkout-');
    await write(root, 'package.json', '{ "name": "fixture", "private": true, "workspaces": ["packages/*"] }');
    await write(root, 'packages/a/package.json', '{ "name": "@fixture/a" }');
    await write(root, 'packages/a/src/entry.ts', `import { side } from './${target}.js';\nexport const entry = side;\n`);
    await write(root, 'packages/a/src/left.ts', 'export const side = 1;\n');
    await write(root, 'packages/a/src/right.ts', 'export const side = 2;\n');
    git(root, 'init', '--quiet');
    await setup(root);
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'fixture');
    return root;
  }

  it.each(['.d.css.ts', 'theme.css.ts'])('keeps the dialect of identical bytes after reading %s first', async (first) => {
    const declaration = 'packages/a/src/.d.css.ts';
    const implementation = 'packages/a/src/theme.css.ts';
    const source = "import './left.js';";
    const root = await checkout('left', (at) => write(at, `packages/a/src/${first}`, source));
    const warm = await temporary('variance-parse-store-warm-');
    process.env[CACHE_VARIABLE] = warm;
    await updateSourceIndex(root);
    await write(root, first === '.d.css.ts' ? implementation : declaration, source);
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'identical bytes in the other dialect');

    for (const cache of [warm, await temporary('variance-parse-store-cold-')]) {
      process.env[CACHE_VARIABLE] = cache;
      await updateSourceIndex(root);
      const { stored } = await openSourceIndexFile(sourceIndexPath(root));
      for (const [file, kind] of [[declaration, 'type'], [implementation, 'imports']] as const) {
        const record = stored.records.get(file)!.record;
        expect.soft(record.edges).toEqual([{ to: 'packages/a/src/left.ts', kind }]);
        const parse = stored.parses.get(keyFor(record.digest!, parseWay(file)));
        expect.soft(parse?.requests.map((item) => item.kind)).toEqual([kind]);
      }
    }
  });

  it('parses nothing again for a directory of a worktree, under the default cache locations', async () => {
    delete process.env[CACHE_VARIABLE];
    const root = await checkout('left');
    await updateSourceIndex(root);
    const second = join(await temporary('variance-parse-store-worktree-'), 'second');
    git(root, 'worktree', 'add', '--quiet', second);

    const part = await updateSourceIndex(join(second, 'packages/a'));
    expect(part.files).toBeGreaterThan(0);
    expect(part.parsed).toBe(0);
    // Only the parses are shared: the directory's own index stays in the worktree.
    expect(sourceIndexPath(join(second, 'packages/a')).startsWith(`${second}/`)).toBe(true);
  });

  // The addon names the stores, so the update in JavaScript fills the ones `ask grep` reads the signatures beside.
  it("names its primary checkout's store for a directory of a worktree, as the addon's reader does", async () => {
    delete process.env[CACHE_VARIABLE];
    const root = await checkout('left');
    await updateSourceIndex(root);
    const second = join(await temporary('variance-parse-store-worktree-'), 'second');
    git(root, 'worktree', 'add', '--quiet', second);
    const below = join(second, 'packages/a');

    expect((await updateSourceIndex(below)).parsed).toBe(0);
    const store = (at: string) => join(at, 'node_modules/.cache/variance-authority/test-selection/.parses/parses.bin');
    expect(await parseStoresFor(below)).toEqual([store(second), store(root)]);
  });

  it("takes no parse of another checkout's bytes that a clean filter makes the same blob", async () => {
    // The filter cleans every `entry.ts` to one blob, so the two checkouts' blobs
    // are the same object while the files on disk import different modules.
    const filtered = async (root: string) => {
      await write(root, '.gitattributes', 'entry.ts filter=same\n');
      git(root, 'config', 'filter.same.clean', "cat >/dev/null; printf 'export const entry = 0;\\n'");
      git(root, 'config', 'filter.same.smudge', 'cat');
    };
    const left = await checkout('left', filtered);
    const right = await checkout('right', filtered);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-alone-');
    await updateSourceIndex(right);
    const alone = await records(right);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(left);
    await updateSourceIndex(right);
    expect(await records(right)).toBe(alone);
  });

  it.each([{}, { packs: false }])('checks actual bytes when a clean filter preserves their length and Git identity, with %o', async (options) => {
    const left = await checkout('left');
    const right = await checkout('rght', async (root) => {
      await write(root, 'packages/a/src/rght.ts', 'export const side = 3;\n');
      await write(root, '.gitattributes', 'entry.ts filter=same\n');
      git(root, 'config', 'filter.same.clean', "sed 's/rght/left/g'");
      git(root, 'config', 'filter.same.smudge', 'cat');
    });
    const entry = 'packages/a/src/entry.ts';
    const blob = (root: string) => execFileSync('git', ['rev-parse', `HEAD:${entry}`], { cwd: root, encoding: 'utf8' });
    expect(blob(right)).toBe(blob(left));

    const aloneCache = await temporary('variance-parse-store-alone-');
    process.env[CACHE_VARIABLE] = aloneCache;
    await updateSourceIndex(right, options);
    const alone = await records(right);
    expect((await openSourceIndexFile(sourceIndexPath(right))).stored.records.get(entry)?.record.edges)
      .toContainEqual({ to: 'packages/a/src/rght.ts', kind: 'imports' });
    // A signature is named by its blob, and this file's bytes are not the blob's: signed from them, it would
    // rule `entry.ts` out of a search for `left` in any checkout that holds the blob as committed.
    const signed = await signedBlobs(aloneCache);
    expect(signed).not.toContain(blob(right).trim());
    expect(signed).toContain(execFileSync('git', ['rev-parse', 'HEAD:packages/a/src/rght.ts'], { cwd: right, encoding: 'utf8' }).trim());

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(left, options);
    const shared = await updateSourceIndex(right, options);
    expect(shared.parsed).toBeLessThan(shared.files);
    expect(await records(right)).toBe(alone);
  });

  // A wave this small is read off the disk, and each file's bytes are told from its blob as they are read.
  it('parses nothing again for a checkout of blobs another read off the disk', async () => {
    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(await checkout('left'));
    const second = await updateSourceIndex(await checkout('left'));
    expect(second.files).toBeGreaterThan(0);
    expect(second.parsed).toBe(0);
  });

  // `packs: false` is the update made in JavaScript, which fills the store from the index it wrote.
  it.each([{}, { packs: false }])('takes no parse another checkout made of bytes it edited after git named them, updating with %o', async (options) => {
    // `edited` holds bytes git still names by the committed blob. Git was told not to
    // look for the edit, as it has not looked for one made after it listed the tree.
    const edited = await checkout('left');
    const clean = await checkout('left');
    git(edited, 'update-index', '--assume-unchanged', 'packages/a/src/entry.ts');
    await write(edited, 'packages/a/src/entry.ts', "import { side } from './right.js';\nexport const entry = side;\n");

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-alone-');
    await updateSourceIndex(clean);
    const alone = await records(clean);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(edited, options);
    await updateSourceIndex(clean);
    expect(await records(clean)).toBe(alone);
  });

  // An index over part of a checkout is kept beside the checkout's own, as `variance docs` keeps a workspace's.
  it("parses nothing again for an index a worktree keeps beside its own, over what its primary checkout's read", async () => {
    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    const primary = await checkout('left');
    await updateSourceIndex(primary);
    const worktree = join(await temporary('variance-parse-store-worktree-'), 'second');
    git(primary, 'worktree', 'add', '--quiet', worktree);

    const part = await updateSourceIndex(worktree, { index: `${sourceIndexPath(worktree)}.workspace.bin`, dirs: ['packages/a'] });
    expect(part.files).toBeGreaterThan(0);
    expect(part.parsed).toBe(0);
  });

  // A worktree's index is its own: no row of its primary checkout's arrives in it unread.
  it('takes no record its primary checkout read of bytes it edited after git named them', async () => {
    const primary = await checkout('left');
    git(primary, 'update-index', '--assume-unchanged', 'packages/a/src/entry.ts');
    await write(primary, 'packages/a/src/entry.ts', "import { side } from './right.js';\nexport const entry = side;\n");
    const worktree = join(await temporary('variance-parse-store-worktree-'), 'second');
    git(primary, 'worktree', 'add', '--quiet', worktree);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-alone-');
    await updateSourceIndex(worktree);
    const alone = await records(worktree);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(primary);
    await updateSourceIndex(worktree);
    expect(await records(worktree)).toBe(alone);
  });

  // The store holds the blob's parse, put there by another worktree, and the primary checkout's row is still of its edit.
  it('takes no record its primary checkout read of bytes it edited, once another worktree stored the blob it names', async () => {
    const primary = await checkout('left');
    git(primary, 'update-index', '--assume-unchanged', 'packages/a/src/entry.ts');
    await write(primary, 'packages/a/src/entry.ts', "import { side } from './right.js';\nexport const entry = side;\n");
    const place = await temporary('variance-parse-store-worktree-');
    const [second, third] = ['second', 'third'].map((name) => join(place, name));
    git(primary, 'worktree', 'add', '--quiet', second!);
    git(primary, 'worktree', 'add', '--quiet', third!);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-alone-');
    await updateSourceIndex(third!);
    const alone = await records(third!);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(primary);
    await updateSourceIndex(second!);
    expect(await updateSourceIndex(third!)).toMatchObject({ reread: 1 });
    expect(await records(third!)).toBe(alone);
  });

  // What a worktree's index starts from is its primary checkout's; what it holds is what a cold index of it holds.
  it("holds what a cold index of a worktree holds, when it starts from its primary checkout's", async () => {
    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    const primary = await checkout('left');
    await updateSourceIndex(primary);
    const worktree = join(await temporary('variance-parse-store-worktree-'), 'second');
    git(primary, 'worktree', 'add', '--quiet', worktree);
    await write(worktree, 'packages/a/src/entry.ts', "import { side } from './right.js';\nexport const entry = side;\n");

    expect(await updateSourceIndex(worktree)).toMatchObject({ reread: 1 });
    const seeded = await records(worktree);
    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-alone-');
    await updateSourceIndex(worktree);
    expect(await records(worktree)).toBe(seeded);
  });

  // Paths of one blob share one parse key, so a clean read of one must not vouch for the others.
  it.each(['first', 'last'] as const)('takes no parse of an edited file whose blob another path holds unedited, the %s one', async (unedited) => {
    const twins = Array.from({ length: 40 }, (_, at) => `packages/a/src/twin-${String(at).padStart(2, '0')}.ts`);
    const text = (target: string) => `import { side } from './${target}.js';\nexport const twin = side;\n`;
    const twinned = async (root: string) => { for (const twin of twins) await write(root, twin, text('left')); };
    const edited = await checkout('left', twinned);
    const clean = await checkout('left', twinned);
    for (const twin of unedited === 'first' ? twins.slice(1) : twins.slice(0, -1)) {
      git(edited, 'update-index', '--assume-unchanged', twin);
      await write(edited, twin, text('right'));
    }

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-alone-');
    await updateSourceIndex(clean);
    const alone = await records(clean);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(edited);
    await updateSourceIndex(clean);
    expect(await records(clean)).toBe(alone);
  });

  it("takes no parse of another checkout's line endings that `core.eol=crlf` writes out of one blob", async () => {
    await expectOwnLineEndings('core.eol', 'crlf');
  });

  // Git reads any nonzero number as true, so each of these writes CRLF.
  it.each(['2', '-1', '01'])("takes no parse of another checkout's line endings that `core.autocrlf=%s` writes out of one blob", async (value) => {
    await expectOwnLineEndings('core.autocrlf', value);
  });

  /** An LF checkout fills a shared store, then a checkout git writes with CRLF under `key=value` reads as it reads alone. */
  async function expectOwnLineEndings(key: string, value: string): Promise<void> {
    // `text=auto` keeps LF in the blob; the setting writes the crlf checkout's
    // files with CRLF once git checks them out again.
    const text = async (root: string) => write(root, '.gitattributes', '* text=auto\n');
    const lf = await checkout('left', text);
    const crlf = await checkout('left', text);
    git(crlf, 'config', key, value);
    git(crlf, 'rm', '--quiet', '--cached', '-r', '.');
    git(crlf, 'reset', '--quiet', '--hard');

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-alone-');
    await updateSourceIndex(crlf);
    const alone = await records(crlf);

    process.env[CACHE_VARIABLE] = await temporary('variance-parse-store-shared-');
    await updateSourceIndex(lf);
    await updateSourceIndex(crlf);
    expect(await records(crlf)).toBe(alone);
  }
});
