import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { digestString } from '../digest.js';
import { cutFiles } from './diff-files.js';
import { sinceTexts } from './stand-texts.js';
import type { Stand } from './stands.js';

const OLD = 'one\ntwo\n';
const EDITED = 'one\nTWO\n';
const OTHER = 'ONE\ntwo\n';

let root: string;
let first: string;
let second: string;

const git = (...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' });
const diffFrom = (commit: string): string => git('diff', '--no-renames', '-U0', commit);

/** `a.ts` is `OLD` at the first commit and `EDITED` at the second, where the record stands; `b.ts` moves with it. */
beforeEach(async () => {
  root = await mkdtemp(resolve(tmpdir(), 'va-stand-texts-'));
  git('init', '-q');
  await writeFile(resolve(root, 'a.ts'), OLD);
  await writeFile(resolve(root, 'b.ts'), OLD);
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  first = git('rev-parse', 'HEAD').trim();
  await writeFile(resolve(root, 'a.ts'), EDITED);
  await writeFile(resolve(root, 'b.ts'), EDITED);
  git('commit', '-qam', 'second');
  second = git('rev-parse', 'HEAD').trim();
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const stand = (test: string, texts?: Readonly<Record<string, string>>): Stand =>
  ({ commit: first, tests: [test], changed: ['a.ts', 'b.ts'], whole: [], ...(texts === undefined ? {} : { texts }) });

/** The working tree's text as git stores it, which is what a selection's tree holds. */
const inTree = (file: string): string | undefined => git('cat-file', 'blob', git('hash-object', '-w', file).trim());

const read = (stands: readonly Stand[], kept: readonly string[] = []) =>
  sinceTexts(stands.map((one) => ({ stand: one, diff: diffFrom(first) })), {
    root, commit: second, tree: inTree, kept: (digest) => kept.find((text) => digestString(text) === digest),
  });

describe('the change since a stand, read from the texts its tests ran over', () => {
  it('leaves out a file the tree holds as the tests ran it, and keeps the others read from the commit', () => {
    const [one] = read([stand('t', { 'a.ts': digestString(EDITED) })]);

    expect(one!.diff).not.toContain('a/a.ts');
    expect(one!.diff).toContain('+++ b/b.ts');
    expect(one!.stand.changed).toEqual(['b.ts']);
    expect(one!.moved).toEqual([]);
    expect(one!.unknown).toEqual([]);
  });

  it('reads the change from the text the tests ran over when the tree holds the commit\'s own text again', async () => {
    await writeFile(resolve(root, 'a.ts'), OLD);

    const [one] = read([stand('t', { 'a.ts': digestString(EDITED) })]);

    expect(one!.diff).toContain('-TWO\n+two');
    expect(one!.moved).toEqual(['a.ts']);
    expect(one!.unknown).toEqual([]);
  });

  it('reads a text neither commit holds from the ones that were kept', () => {
    const [one] = read([stand('t', { 'a.ts': digestString(OTHER) })], [OTHER]);

    expect(one!.diff).toContain('-ONE\n-two\n+one\n+TWO');
    expect(one!.stand.changed).toContain('a.ts');
    expect(one!.unknown).toEqual([]);
  });

  it('names a text nobody kept and charges its file whole, never as unchanged', () => {
    const [one] = read([stand('t', { 'a.ts': digestString(OTHER) })]);

    expect(one!.unknown).toEqual(['a.ts']);
    expect(one!.moved).toEqual(['a.ts']);
    expect(cutFiles(one!.diff, new Set(['a.ts'])).cut.get('a.ts')?.trim()).toBe('diff --git a/a.ts b/a.ts');
    expect(one!.stand.changed).toContain('a.ts');
  });

  it('charges a file whole when git writes no hunks for a text that differs, as it does for a binary one', () => {
    const binary = 'one\0\ntwo\n';

    const [one] = read([stand('t', { 'a.ts': digestString(binary) })], [binary]);

    expect(cutFiles(one!.diff, new Set(['a.ts'])).cut.get('a.ts')?.trim()).toBe('diff --git a/a.ts b/a.ts');
    expect(one!.unknown).toEqual([]);
  });

  it('charges a file whole when bytes that are not UTF-8 make two texts read alike', async () => {
    const latin = (byte: number) => Buffer.from([0x61, byte, 0x0a]);
    await writeFile(resolve(root, 'a.ts'), latin(0xe9));
    const ran = latin(0xe8).toString('utf8');

    const [one] = read([stand('t', { 'a.ts': digestString(ran) })], [ran]);

    expect(cutFiles(one!.diff, new Set(['a.ts'])).cut.get('a.ts')?.trim()).toBe('diff --git a/a.ts b/a.ts');
  });

  it.each([
    ['gained its final newline', 'one\ntwo', 'one\ntwo\n', '-two\n\\ No newline at end of file\n+two'],
    ['lost its final newline', 'one\ntwo\n', 'one\ntwo', '-two\n+two\n\\ No newline at end of file'],
    ['moved to CRLF', 'one\ntwo\n', 'one\ntwo\r\n', '-two\n+two\r'],
  ])('reads a change when the text only %s since the run', async (_, ran, tree, change) => {
    await writeFile(resolve(root, 'a.ts'), tree);

    const [one] = read([stand('t', { 'a.ts': digestString(ran) })], [ran]);

    expect(one!.diff).toContain(change);
    expect(one!.unknown).toEqual([]);
  });

  it.each([['without a final newline', 'one\ntwo'], ['with CRLF', 'one\r\ntwo\r\n']])('reads no change when the tree holds the text the tests ran over, %s', async (_, text) => {
    await writeFile(resolve(root, 'a.ts'), text);

    const [one] = read([stand('t', { 'a.ts': digestString(text) })]);

    expect(one!.diff).not.toContain('a/a.ts');
    expect(one!.unknown).toEqual([]);
  });

  it('writes one change for each stand that ran over the same text', () => {
    const stands = read([stand('t', { 'a.ts': digestString(OTHER) }), stand('u', { 'a.ts': digestString(OTHER), 'b.ts': digestString(EDITED) })], [OTHER]);

    for (const one of stands) expect(one.diff).toContain('-ONE\n-two\n+one\n+TWO');
    expect(stands.map((one) => one.diff.includes('b/b.ts'))).toEqual([true, false]);
  });

  it('leaves a stand that names no text as git wrote its change', () => {
    const [plain, over] = read([stand('t'), stand('u', { 'a.ts': digestString(EDITED) })]);

    expect(plain).toEqual({ stand: stand('t'), diff: diffFrom(first), unknown: [], moved: [] });
    expect(over!.stand.tests).toEqual(['u']);
  });
});
