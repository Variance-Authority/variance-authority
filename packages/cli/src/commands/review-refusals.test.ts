import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { readFlags } from '../args.js';
import { OperatorError } from '../exit.js';
import { parseReviewArgs } from '../review-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { changed } from './review-fixture.js';
import { formatReview } from './review-text.js';
import { review } from './review.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));
// Cut so a test can refuse the update as a full disk would, whoever runs the suite: a directory's mode does not stop root.
const update = vi.hoisted(() => ({ fails: undefined as string | undefined }));
vi.mock('@variance-authority/sense/published', async (importOriginal) => {
  const original = await importOriginal<typeof import('@variance-authority/sense/published')>();
  const updateSourceIndex: typeof original.updateSourceIndex = (...args) =>
    update.fails === undefined ? original.updateSourceIndex(...args) : Promise.reject(new Error(update.fails));
  return { ...original, updateSourceIndex };
});

function parse(argv: readonly string[]) {
  return parseReviewArgs(readFlags(argv, 'review', flagsFor('review'), synopsisFor('review')));
}

describe('a review that cannot be made', () => {
  it('is refused as unrecorded when no run listed itself and no base is named', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-review-bare-'));

    const refused = review(parse(['--root', root]));
    await expect(refused).rejects.toThrow(/no run has listed itself.*nothing records where this change starts\. Name the base with `--since <ref>`\./su);
    await expect(refused).rejects.not.toThrow(/[Rr]un the suite/);
  });

  it('says a shallow clone can lack the start, and how to check out every commit, when nothing records one', async () => {
    const source = await mkdtemp(join(tmpdir(), 'variance-review-whole-'));
    const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'ignore' });
    git(source, 'init', '-q');
    git(source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'one');
    git(source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'two');
    const root = await mkdtemp(join(tmpdir(), 'variance-review-shallow-'));
    git(root, 'clone', '-q', '--depth', '1', `file://${source}`, '.');

    const refused = review(parse(['--root', root]));

    await expect(refused).rejects.toThrow(/nothing records where this change starts/);
    await expect(refused).rejects.toThrow('This clone is shallow, so it can lack that start: check out every commit and no trees:');
    await expect(refused).rejects.toThrow('`fetch-depth: 0` with `filter: tree:0` on `actions/checkout`');
  });

  it('says how to check out every commit when the named start cannot be read as a diff', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-review-undiffed-'));
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'one'], { cwd: root });

    const refused = review(parse(['--root', root, '--since', 'no-such-ref']));

    await expect(refused).rejects.toThrow('`no-such-ref` could not be read as a diff.');
    await expect(refused).rejects.toThrow('check out every commit and no trees: `git clone --filter=tree:0`, or `fetch-depth: 0` with `filter: tree:0` on `actions/checkout`.');
  });

  it('refuses a runs record that is there and cannot be read, as an operator error naming it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-review-unread-'));
    const runs = commitRunsFile(testCoverageFile(root));
    await mkdir(runs, { recursive: true });

    const refused = review(parse(['--root', root]));

    await expect(refused).rejects.toBeInstanceOf(OperatorError);
    await expect(refused).rejects.toThrow(`the runs record at ${runs} could not be read`);
    await expect(refused).rejects.toThrow(
      /It records where this change starts, and a review that read it as absent would start from a guess\. Name the base with `--since <ref>`\.$/,
    );
    await expect(refused).rejects.not.toThrow(/run the suite|delete it/i);
  });

  describe('with the base named', () => {
    const cwd = process.cwd();
    afterEach(() => process.chdir(cwd));

    it('answers from it, rather than refusing a record it no longer needs for the start', async () => {
      const { root, first } = await changed();
      await mkdir(commitRunsFile(testCoverageFile(root)), { recursive: true });

      const answer = await review(parse(['--since', first, '--root', root]));

      expect(answer).toMatchObject({ base: 'since', from: first });
      expect(answer.runs).toBeUndefined();
      expect(answer.motion).toBeUndefined();
      expect(answer.files.map((file) => file.file)).toContain('src/total.ts');
      expect(answer.files.every((file) => file.cases === undefined)).toBe(true);
    });

    it('says why the drift from the walk was not checked, rather than leaving it out', async () => {
      const { root, first } = await changed();
      await mkdir(commitRunsFile(testCoverageFile(root)), { recursive: true });

      const answer = await review(parse(['--since', first, '--root', root]));

      expect(answer.drift).toEqual({ unchecked: expect.stringContaining('no runs record') });
    });

    it('says which text the record ran over is not known when the source index cannot be brought up to the checkout, and why, beside the answer', async () => {
      const { root, first, against } = await changed();
      await updateSourceIndex(root);
      // Written after the index was: the update has something to write, and the disk refuses it.
      await writeFile(join(root, 'NOTES.md'), 'notes\n');
      update.fails = 'ENOSPC: no space left on device, write';
      try {
        const answer = await review(parse(['--since', first, '--against', against, '--root', root]));

        expect(answer).toMatchObject({ from: first, record: 'before', base: 'since' });
        expect(answer.notUpdated).toMatch(
          /^The source index at .+ could not be updated to the checkout: .*no space left on device.*, so which text the record ran over is not known, and its rows are read as the cases that stood on the changed lines\.$/su,
        );
        expect(formatReview(answer, 'text')).toContain(`\n\n${answer.notUpdated}\n`);
        expect(formatReview(answer, 'markdown')).toContain(`<sub>${answer.notUpdated}</sub>`);
      } finally {
        update.fails = undefined;
      }
    });

    it('reads an added import as a changed load when the source index cannot be brought up to the checkout, since it may lack what the import loads', async () => {
      const { root, first } = await changed({
        others: { 'src/uses.ts': ['export const one = 1;\n', "import { applyDiscount } from './total';\nexport const one = 1;\nexport const two = () => applyDiscount(2);\n"] },
      });
      const verdict = async () => (await review(parse(['--since', first, '--root', root]))).files.find(({ file }) => file === 'src/uses.ts')?.verdict;

      expect(await verdict()).not.toBe('load');
      await writeFile(join(root, 'NOTES.md'), 'notes\n');
      update.fails = 'ENOSPC: no space left on device, write';
      try {
        expect(await verdict()).toBe('load');
      } finally {
        update.fails = undefined;
      }
    });

    it('says beside the answer that the record could not be read, and what that leaves open', async () => {
      const { root, first } = await changed();
      const runs = commitRunsFile(testCoverageFile(root));
      await mkdir(runs, { recursive: true });

      const answer = await review(parse(['--since', first, '--root', root]));
      const gap = `The runs record at ${runs} could not be read`;

      expect(answer.runsUnread).toMatch(new RegExp(`^${gap.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}.*so which test files the runs wrote cannot be said, and no case is said to have moved\\.$`, 'su'));
      expect(formatReview(answer, 'text')).toContain(`\n\n${answer.runsUnread}\n`);
      expect(formatReview(answer, 'markdown')).toContain(`<sub>${answer.runsUnread}</sub>`);
    });
  });

  it('refuses a format it does not write', () => {
    expect(() => parse(['--format', 'html'])).toThrow(/--format must be text, markdown, json or handover/);
  });
});
