import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '../published.js';
import { realPath } from '../resolve.js';
import { sourceIndexPath } from '../source-index.js';
import { changeHops, handHops } from './change-hops.js';
import { encodeHandedSelection } from './handed-selection.js';

describe('how far a test is from what changed since it was timed', () => {
  let root: string;
  let commit: string;

  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const write = async (file: string, text: string) => {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  };
  const timedAt = (at?: string) => ({ recording: 'coverage.va', times: new Map<string, number>(), ...(at === undefined ? {} : { commit: at }) });

  /** A type's import of the change is no distance: a run loads nothing through it. */
  const hopsAt = async (times: Parameters<typeof changeHops>[1], from?: string) => {
    const hops = await changeHops(root, times, from);
    if (typeof hops !== 'function') throw new Error(hops.unread);
    return ['own', 'unit', 'panel', 'apart', 'typed', 'new'].map((name) => hops(`test/${name}.test.ts`));
  };

  beforeAll(async () => {
    root = realPath(await mkdtemp(join(tmpdir(), 'variance-change-hops-')));
    await write('package.json', '{ "name": "fixture" }');
    await write('.gitignore', '.variance-authority/\n.variance-authority-handed/\nnode_modules/\n');
    await write('src/unit.ts', 'export const unit = 1;\n');
    await write('src/panel.ts', "export { unit } from './unit.js';\n");
    await write('src/apart.ts', 'export const apart = 1;\n');
    await write('test/unit.test.ts', "import '../src/unit.js';\n");
    await write('test/panel.test.ts', "import '../src/panel.js';\n");
    await write('test/apart.test.ts', "import '../src/apart.js';\n");
    await write('test/own.test.ts', 'export {};\n');
    await write('test/typed.test.ts', "import type { unit } from '../src/unit.js';\nexport type One = typeof unit;\n");
    git('init', '--quiet');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'fixture');
    commit = git('rev-parse', 'HEAD');
    await write('src/unit.ts', 'export const unit = 2;\n');
    await write('test/own.test.ts', 'export const own = 1;\n');
  });

  afterAll(() => rm(root, { recursive: true, force: true }));

  it('is not answered before a source index is published', async () => {
    expect(await changeHops(root, timedAt(commit))).toEqual({ unread: 'no source index is published; run `variance index`' });
  });

  it('counts the imports from each test to the nearest changed file', async () => {
    await updateSourceIndex(root);

    expect(await hopsAt(timedAt(commit))).toEqual([0, 1, 2, undefined, undefined, undefined]);
  });

  it('counts a test git does not track yet as changed, before the index holds it', async () => {
    await updateSourceIndex(root);
    await write('test/new.test.ts', 'export {};\n');

    expect(await hopsAt(timedAt(commit))).toEqual([0, 1, 2, undefined, undefined, 0]);
    await rm(join(root, 'test/new.test.ts'));
  });

  it("measures a branch's change from where the cli says it started, not from the commit a run on it recorded", async () => {
    await updateSourceIndex(root);
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-am', 'the change');
    const head = git('rev-parse', 'HEAD');

    await write('src/apart.ts', 'export const apart = 2;\n');
    expect(await hopsAt(timedAt(head))).toEqual([undefined, undefined, undefined, 1, undefined, undefined]);
    git('checkout', '--', 'src/apart.ts');
    await write('node_modules/@variance-authority/cli/package.json', '{ "name": "@variance-authority/cli", "type": "module", "exports": "./index.js" }');
    await write('node_modules/@variance-authority/cli/index.js', `export const changeStart = async (asked) => asked.commit === '${head}' ? '${commit}' : undefined;\n`);
    expect(await hopsAt(timedAt(head), root)).toEqual([0, 1, 2, undefined, undefined, undefined]);
  });

  it('measures from what the recorded commit brought when nothing has changed since it', async () => {
    const head = git('rev-parse', 'HEAD');
    await updateSourceIndex(root);

    expect(await hopsAt(timedAt(head), dirname(root))).toEqual([0, 1, 2, undefined, undefined, undefined]);
  });

  it('is not answered when nothing has changed since a commit this clone holds no parent of', async () => {
    const head = git('rev-parse', 'HEAD');
    git('checkout', '--quiet', commit);
    await updateSourceIndex(root);

    expect(await changeHops(root, timedAt(commit), dirname(root))).toEqual({ unread: `nothing differs from ${commit.slice(0, 12)}, and this clone holds no parent of it` });
    git('checkout', '--quiet', head);
  });

  it('is not answered for times of no commit, or of one this clone does not hold', async () => {
    await updateSourceIndex(root);

    expect(await changeHops(root, timedAt())).toEqual({ unread: 'the record names no commit' });
    expect(await changeHops(root, timedAt('a'.repeat(40)))).toEqual({ unread: expect.stringContaining('a'.repeat(40)) });
  });

  describe('handed on beside the record', () => {
    const own = ['own', 'unit', 'panel', 'apart', 'typed'].map((name) => `test/${name}.test.ts`);
    let record: { recording: string; times: Map<string, number>; untimed: string[]; commit: string };

    beforeEach(async () => {
      await mkdir(join(root, '.variance-authority-handed'), { recursive: true });
      record = {
        recording: join(root, '.variance-authority-handed', 'coverage.bin'),
        times: new Map(own.slice(1).map((file) => [file, 1])),
        untimed: own.slice(0, 1),
        commit,
      };
      await updateSourceIndex(root);
    });

    afterEach(() => rm(join(root, '.variance-authority-handed'), { recursive: true, force: true }));

    it('are the ones an index would give, with no index in the checkout', async () => {
      const read = await hopsAt(record);
      expect(await handHops(root, record)).toBeUndefined();
      await rm(sourceIndexPath(root));

      expect(read).toEqual([0, 1, 2, undefined, undefined, undefined]);
      expect(await hopsAt(record)).toEqual(read);
    });

    it('are not used once the checkout holds another change, and the reason is said', async () => {
      await handHops(root, record);
      await rm(sourceIndexPath(root));
      await write('src/apart.ts', 'export const apart = 3;\n');

      expect(await changeHops(root, record)).toEqual({ unread: expect.stringMatching(/handed on were worked out for another change, where src\/apart\.ts is not changed, and no source index/) });
      git('checkout', '--', 'src/apart.ts');
    });

    it('are not used for a record of another commit, and the index answers where there is one', async () => {
      await handHops(root, record);
      const other = { ...record, commit: git('rev-parse', 'HEAD') };
      await write('src/apart.ts', 'export const apart = 4;\n');
      await updateSourceIndex(root);

      expect(await hopsAt(other, dirname(root))).toEqual([undefined, undefined, undefined, 1, undefined, undefined]);
      git('checkout', '--', 'src/apart.ts');
    });

    it.each(['', '{"head":', 'null', '{}'])('give way to the index when the file does not read, holding %j', async (held) => {
      const read = await hopsAt(record);
      await writeFile(join(dirname(record.recording), 'hops.json'), held);

      expect(await hopsAt(record)).toEqual(read);
      await rm(sourceIndexPath(root));
      expect(await changeHops(root, record)).toEqual({ unread: expect.stringMatching(/^the distances handed on do not read, and no source index/) });
    });

    it('name the commit they were worked out at, once the checkout is at another', async () => {
      const at = git('rev-parse', 'HEAD');
      await handHops(root, record);
      git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '--allow-empty', '-m', 'another');
      await rm(sourceIndexPath(root));

      const read = await changeHops(root, record);
      git('reset', '--quiet', '--soft', at);
      expect(read).toEqual({ unread: expect.stringContaining(`for another change, at ${at.slice(0, 12)}, and no source index`) });
    });

    it('name the commit their change was counted from, for a record of another commit', async () => {
      await handHops(root, record);
      await rm(sourceIndexPath(root));

      expect(await changeHops(root, { ...record, commit: git('rev-parse', 'HEAD') }, dirname(root)))
        .toEqual({ unread: expect.stringContaining(`for another change, counted from ${commit.slice(0, 12)}, and no source index`) });
    });

    it('name a file changed only where they were worked out, such as what a build left there', async () => {
      await write('src/left.ts', '');
      await handHops(root, record);
      await rm(join(root, 'src/left.ts'));
      await rm(sourceIndexPath(root));

      expect(await changeHops(root, record)).toEqual({ unread: expect.stringContaining('for another change, where src/left.ts is changed too,') });
    });

    it('are not handed on where no times were read', async () => {
      expect(await handHops(root, { unread: 'nothing is recorded there' })).toBe('no times were read');
    });

    it('are not handed on where no index can give them, and the reason is said', async () => {
      await rm(sourceIndexPath(root));

      expect(await handHops(root, record)).toBe('no source index is published; run `variance index`');
    });
  });
});

describe("a shard handed the reading its run's plan made (#2828)", () => {
  let dir: string;

  beforeEach(async () => {
    dir = realPath(await mkdtemp(join(tmpdir(), 'variance-change-hops-handed-')));
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  const timed = { recording: 'coverage.va', times: new Map<string, number>(), commit: 'f'.repeat(40) };

  const measured = { distances: [
    { test: 'test/near.test.ts', bearing: 'import', hops: 1 },
    { test: 'test/far.test.ts', bearing: 'import', hops: 3 },
    { test: 'test/unmet.test.ts', bearing: 'unexplained' },
  ] };

  it.each([
    ['legacy', JSON.stringify({ version: 1, input: { ground: measured } })],
    ['ordinary', encodeHandedSelection({ once: { answer: JSON.stringify(measured) } })],
    ['tested', encodeHandedSelection({ queue: { reading: measured } })],
  ])('orders by the distances a %s reading measured, with no git and no index', async (_kind, handed) => {
    const reading = join(dir, 'unit.json');
    await writeFile(reading, handed);

    const hops = await changeHops(dir, timed, dir, reading);

    if (typeof hops !== 'function') throw new Error(hops.unread);
    expect(['near', 'far', 'unmet', 'other'].map((name) => hops(`test/${name}.test.ts`))).toEqual([1, 3, undefined, undefined]);
  });

  it('does not use ordinary distances in a tested reading', async () => {
    const reading = join(dir, 'mixed.json');
    await writeFile(reading, JSON.stringify({
      version: 3, queue: { reading: {} },
      input: { ground: { distances: [{ test: 'test/near.test.ts', hops: 1 }] } },
    }));

    expect(await changeHops(dir, timed, dir, reading)).toEqual({ unread: `the reading ${reading} was made without \`--at-distance\`, so it measured no distances` });
  });

  it('says why when that reading measured no distances, and reads no git for them', async () => {
    const reading = join(dir, 'unit.json');
    await writeFile(reading, JSON.stringify({ version: 1, input: { ground: { kind: 'read' } } }));

    expect(await changeHops(dir, timed, dir, reading)).toEqual({ unread: `the reading ${reading} was made without \`--at-distance\`, so it measured no distances` });
  });
});
