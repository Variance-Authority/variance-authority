import { landed } from '@variance-authority/help/tools';
import { describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { commit, edit, git, lines, primary, publish, write } from './ask-concurrent.fixture.js';
import { run } from './ask-packages.fixture.js';

/**
 * `variance ask landed`, through the command a person types, over a mainline
 * that is a remote-tracking ref and a checkout that recorded no run.
 */

/** Commit from now on as `day`, so the window can leave the seed out. */
function on(day: string): void {
  vi.stubEnv('GIT_AUTHOR_DATE', `${day}T12:00:00Z`);
  vi.stubEnv('GIT_COMMITTER_DATE', `${day}T12:00:00Z`);
}

function dated(root: string, message: string, day: string): void {
  on(day);
  commit(root, message);
}

async function asked(root: string, args: readonly string[]): Promise<{ readonly out: string; readonly err: string; readonly code: number }> {
  process.chdir(root);
  return run(['ask', 'landed', ...args]);
}

describe('variance ask landed', () => {
  it('names the window, the mainline, the lines two commits changed, and that no record was joined', async () => {
    on('2026-10-01');
    const root = primary();
    edit(root, 'src/a.ts', 5, 'export const line5 = 50;');
    dated(root, 'five', '2026-11-20');
    edit(root, 'src/b.ts', 5, 'export const line5 = 50;');
    dated(root, 'other file', '2026-11-21');
    edit(root, 'src/a.ts', 5, 'export const line5 = 500;');
    dated(root, 'five again', '2026-11-22');
    publish(root);

    const answered = await asked(root, ['--files', 'src/a.ts', '--after', '2026-11-19']);

    expect(answered.err).toBe('');
    expect(answered.code).toBe(EXIT_CLEAN);
    const out = answered.out;
    expect(out).toMatch(/^src\/a\.ts: 2 commits landed since 2026-11-19 on refs\/remotes\/origin\/main at [0-9a-f]{10}, read by first parents; complete\.$/mu);
    expect(out).toMatch(/^ {2}src\/a\.ts:5 by 2: [0-9a-f]{10}, [0-9a-f]{10}$/mu);
    expect(out).not.toContain('other file');
    expect(out).toMatch(/^Record: unavailable, /mu);
    expect(out).toContain('Next: `variance covering --file src/a.ts --line 5`');
  });

  it('says partial, and names the file, when a file a commit wrote lines in is binary in the checkout', async () => {
    on('2026-10-01');
    const root = primary();
    edit(root, 'src/a.ts', 5, 'export const line5 = 50;');
    dated(root, 'five', '2026-11-20');
    write(root, 'src/a.ts', 'binary\0now\n');
    dated(root, 'binary', '2026-11-21');
    publish(root);

    const answered = await asked(root, ['--files', 'src/a.ts', '--after', '2026-11-19']);

    expect(answered.err).toBe('');
    expect(answered.code).toBe(EXIT_CLEAN);
    expect(answered.out).toMatch(/^src\/a\.ts: 2 commits landed since 2026-11-19 on .*; partial\.$/mu);
    expect(answered.out).toMatch(/^ {2}git reads src\/a\.ts as binary, as [0-9a-f]{10} wrote it or as this checkout holds it, so where the lines it wrote stand is not known\.$/mu);
  });

  it('as `docs_landed`, says partial, names the file, and keeps the commit for lines asked, when a commit of the window wrote a file as binary', () => {
    on('2026-10-01');
    const root = primary();
    write(root, 'src/a.ts', 'binary\0now\n');
    write(root, 'src/c.bin', 'new\0binary\n');
    dated(root, 'binary', '2026-11-20');
    publish(root);
    const ask = (said: string): string => landed.run(undefined, { files: [said], after: '2026-11-19' }, { root, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } });

    expect(ask('src/a.ts:1-3')).toMatch(/^src\/a\.ts:1-3: 1 commit landed since 2026-11-19 .*; partial\.$/mu);
    expect(ask('src/a.ts:1-3')).toMatch(/^ {2}git reads src\/a\.ts as binary, as [0-9a-f]{10} wrote it or as this checkout holds it, so where the lines it wrote stand is not known\.$/mu);
    expect(ask('src/c.bin')).toMatch(/^src\/c\.bin: 1 commit landed since 2026-11-19 .*; partial\.$/mu);
    expect(ask('src/c.bin')).toMatch(/^ {2}git reads src\/c\.bin as binary, /mu);
  });

  it('as `docs_landed`, says partial and names a binary file whose name git quotes, a tab or a double quote in it', () => {
    on('2026-10-01');
    const root = primary();
    write(root, 'src/tab\there.bin', 'new\0binary\n');
    write(root, 'src/quote"here.bin', 'new\0binary\n');
    dated(root, 'binary', '2026-11-20');
    publish(root);
    const ask = (said: string): string => landed.run(undefined, { files: [said], after: '2026-11-19' }, { root, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } });

    expect(ask('src/tab\there.bin')).toMatch(/^src\/tab\there\.bin: 1 commit landed since 2026-11-19 .*; partial\.$/mu);
    expect(ask('src/tab\there.bin')).toMatch(/^ {2}git reads src\/tab\there\.bin as binary, /mu);
    expect(ask('src/quote"here.bin')).toMatch(/^src\/quote"here\.bin: 1 commit landed since 2026-11-19 .*; partial\.$/mu);
    expect(ask('src/quote"here.bin')).toMatch(/^ {2}git reads src\/quote"here\.bin as binary, /mu);
  });

  it('as `docs_landed`, says a window nothing landed in is complete, says it joined no record, and names the question over a month', () => {
    on('2026-10-01');
    const root = primary();
    publish(root);

    const out = landed.run(undefined, { files: ['src/a.ts'], after: '2026-11-19' }, { root, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } });

    expect(out).toMatch(/^src\/a\.ts: 0 commits landed since 2026-11-19 on .*; complete\.$/mu);
    expect(out).toContain('Record: not joined here;');
    expect(out).toContain('Next: `variance ask landed --files src/a.ts --after 1m` reads a month.');
  });

  it('as `docs_landed`, refuses when the host selected no mainline, rather than reading the remote\'s head', () => {
    const root = primary();
    publish(root);

    expect(() => landed.run(undefined, { files: ['src/a.ts'] }, { root })).toThrow('this host selected no mainline');
  });

  it('refuses as `concurrent` does when no mainline is selected, rather than reading a default one', async () => {
    const root = primary();
    git(['symbolic-ref', '--delete', 'refs/remotes/origin/HEAD'], root);

    const answered = await asked(root, ['--files', 'src/a.ts']);

    expect(answered.code).not.toBe(EXIT_CLEAN);
    expect(answered.err).toContain('No mainline to measure from: none is configured, the remote names no head branch');
  });

  it('as `docs_landed`, lists a commit that only deleted lines for the lines around where they were, and gives it no region', () => {
    on('2026-10-01');
    const root = primary();
    write(root, 'src/a.ts', lines(13) + lines(5, 16));
    dated(root, 'deleted 14 and 15', '2026-11-20');
    publish(root);
    const ask = (said: string): string => landed.run(undefined, { files: [said], after: '2026-11-19' }, { root, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } });

    expect(ask('src/a.ts:10-20')).toMatch(/^src\/a\.ts:10-20: 1 commit landed since 2026-11-19 .*; complete\.$/mu);
    expect(ask('src/a.ts:14-20')).toMatch(/^src\/a\.ts:14-20: 1 commit landed since 2026-11-19 /mu);
    expect(ask('src/a.ts:1-5')).toMatch(/^src\/a\.ts:1-5: 0 commits landed since 2026-11-19 /mu);
    expect(ask('src/a.ts:10-20')).not.toMatch(/ by \d: /mu);
  });

  it('as `docs_landed`, lists a commit whose removed lines a later commit left unplaced, and says partial', () => {
    on('2026-10-01');
    const root = primary();
    write(root, 'src/a.ts', lines(13) + lines(5, 16));
    dated(root, 'deleted 14 and 15', '2026-11-20');
    edit(root, 'src/a.ts', 13, 'export const line13 = 130;');
    dated(root, 'thirteen', '2026-11-21');
    publish(root);

    const out = landed.run(undefined, { files: ['src/a.ts:1-5'], after: '2026-11-19' }, { root, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } });

    expect(out).toMatch(/^src\/a\.ts:1-5: 1 commit landed since 2026-11-19 .*; partial\.$/mu);
    expect(out).toMatch(/^ {2}a later commit changed the lines around those [0-9a-f]{10} removed from src\/a\.ts, so whether they were among the asked lines is not known/mu);
  });

  it('reads lines asked through an absolute path, or through `..`, as the file the checkout spells', async () => {
    on('2026-10-01');
    const root = primary();
    edit(root, 'src/a.ts', 5, 'export const line5 = 50;');
    dated(root, 'five', '2026-11-20');
    publish(root);

    for (const said of [`${root}/src/a.ts:5`, 'src/../src/a.ts:5']) {
      const answered = await asked(root, ['--files', said, '--after', '2026-11-19']);

      expect(answered.code).toBe(EXIT_CLEAN);
      expect(answered.out).toMatch(/^src\/a\.ts:5: 1 commit landed since 2026-11-19 /mu);
    }
  });

  it('refuses lines of two files, and a window it cannot read', async () => {
    const root = primary();

    const both = await asked(root, ['--files', 'src/a.ts:1-2,src/b.ts:3-4']);
    expect(both.code).not.toBe(EXIT_CLEAN);
    expect(both.err).toContain('takes lines of one file alone');

    const window = await asked(root, ['--files', 'src/a.ts', '--after', 'last week']);
    expect(window.code).not.toBe(EXIT_CLEAN);
    expect(window.err).toContain('`--after` takes a date');
  });
});
