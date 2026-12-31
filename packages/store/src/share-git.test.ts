import { execFileSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { variancePrecondition } from '@variance-authority/sense/precondition';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atCommit, findEntry, publishLine, readLine, type ShareEntry } from '@variance-authority/core/share';
import { createGitLineCell, gitDescends, headerEnv } from './share-git.js';

const MAIN = { kind: 'mainline', name: 'release/2.0' } as const;
const REF = 'refs/variance/mainline/release/2.0';
const IMAGE = 'e'.repeat(64);
const ascii = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));
const entry = (name: string, commit: string, text: string, images?: string[]): ShareEntry => ({
  name,
  commit,
  bytes: ascii(text),
  ...(images !== undefined ? { images } : {}),
});
const descends = async (): Promise<boolean> => false;

/**
 * Against a real bare repository over `file://`, which speaks the same
 * protocol a hosted remote does, filters and leases included.
 */
describe('createGitLineCell', () => {
  beforeEach(() => variancePrecondition('fixture', { remote: 'accepts' }));
  let home = '';
  let url = '';
  let remote = '';
  const git = (dir: string, ...args: string[]): string =>
    execFileSync('git', ['--git-dir', dir, ...args], { encoding: 'utf8', env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'va-git-line-'));
    remote = join(home, 'remote.git');
    execFileSync('git', ['init', '--bare', '-q', remote]);
    git(remote, 'config', 'uploadpack.allowFilter', 'true');
    git(remote, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
    url = `file://${remote}`;
  });

  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  /** A commit on the remote whose tree holds `text`, on no ref. */
  const commitOf = (text: string, ...parents: string[]): string => {
    const blob = execFileSync('git', ['--git-dir', remote, 'hash-object', '-w', '--stdin'], { input: text, encoding: 'utf8' }).trim();
    const tree = execFileSync('git', ['--git-dir', remote, 'mktree'], { input: `100644 blob ${blob}\tfile\n`, encoding: 'utf8' }).trim();
    return execFileSync('git', ['--git-dir', remote, 'commit-tree', tree, ...parents.flatMap((one) => ['-p', one]), '-m', text], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    }).trim();
  };

  const cellAt = (name: string) => createGitLineCell({ url, gitDir: join(home, name) });

  it('holds a line as one commit, and reads it from another cache', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', 'aaaa', 'one', [IMAGE])], { descends, image });
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', 'bbbb', 'two', [IMAGE])], { descends, image });
    expect(git(remote, 'rev-list', '--count', REF).trim()).toBe('1');

    const read = await readLine(cellAt('b'), MAIN);
    if ('kind' in read) throw new Error(read.kind);
    const found = findEntry(read.manifest, 'report-v1');
    if ('kind' in found) throw new Error(found.kind);
    expect(found.commit).toBe('bbbb');
    expect(await read.entry(found)).toEqual(ascii('two'));
    expect(await read.image(IMAGE)).toEqual(ascii('png'));
  });

  it('publishes over a held image without reading it, and drops what nothing names', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', 'aaaa', 'one', [IMAGE])], { descends, image });
    await publishLine(cellAt('fresh'), MAIN, [entry('suite-v1/web', 'aaaa', 'web')], { descends, image });
    const blob = git(remote, 'rev-parse', `${REF}:images/${IMAGE}`).trim();
    expect(() => git(join(home, 'fresh', 'variance-lines'), 'cat-file', '-e', blob)).toThrow();

    await publishLine(cellAt('fresh'), MAIN, [entry('report-v1', 'bbbb', 'two')], { descends, image });
    expect(git(remote, 'ls-tree', '-r', '--name-only', REF).split('\n').filter((path) => path.startsWith('images/'))).toEqual([]);
  });

  it('re-reads and keeps both entries when another cache wrote first', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const slow = cellAt('slow');
    await publishLine(slow, MAIN, [entry('suite-v1/web', 'aaaa', 'web')], { descends, image });
    const racing = {
      ...slow,
      async store(...args: Parameters<typeof slow.store>) {
        racing.store = slow.store;
        await publishLine(cellAt('fast'), MAIN, [entry('suite-v1/app', 'aaaa', 'app')], { descends, image });
        return slow.store(...args);
      },
    };
    const result = await publishLine(racing, MAIN, [entry('report-v1', 'aaaa', 'r')], { descends, image });
    expect(result).toMatchObject({ written: ['report-v1'], attempts: 2 });
    const read = await readLine(cellAt('reader'), MAIN);
    if ('kind' in read) throw new Error(read.kind);
    expect(read.manifest.entries.map((held) => held.name)).toEqual(['report-v1', 'suite-v1/app', 'suite-v1/web']);
  });

  // The lease above is checked against what the remote advertised. A remote
  // that moves while the pack uploads — a hosted remote, while another run's
  // publish lands — refuses at its own ref update instead, `[remote rejected]`.
  it('re-reads and keeps both entries when another cache wrote while the push was in flight', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    await publishLine(cellAt('slow'), MAIN, [entry('suite-v1/web', 'aaaa', 'web')], { descends, image });
    const before = git(remote, 'rev-parse', REF).trim();
    await publishLine(cellAt('fast'), MAIN, [entry('suite-v1/app', 'aaaa', 'app')], { descends, image });
    const landed = git(remote, 'rev-parse', REF).trim();
    git(remote, 'update-ref', REF, before);
    const hook = join(remote, 'hooks', 'pre-receive');
    await writeFile(
      hook,
      [
        '#!/bin/sh',
        'unset GIT_QUARANTINE_PATH GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES',
        `git update-ref ${REF} ${landed}`,
        'rm -f "$0"',
        '',
      ].join('\n'),
      { mode: 0o755 },
    );

    const result = await publishLine(cellAt('slow'), MAIN, [entry('report-v1', 'aaaa', 'r')], { descends, image });
    expect(result).toMatchObject({ written: ['report-v1'], attempts: 2 });
    const read = await readLine(cellAt('reader'), MAIN);
    if ('kind' in read) throw new Error(read.kind);
    expect(read.manifest.entries.map((held) => held.name)).toEqual(['report-v1', 'suite-v1/app', 'suite-v1/web']);
  });

  it('reports a push the remote refuses while the line stands where it was read', async () => {
    variancePrecondition('fixture', { remote: 'refuses' });
    const image = async (): Promise<Uint8Array> => ascii('png');
    await publishLine(cellAt('a'), MAIN, [entry('suite-v1/web', 'aaaa', 'web')], { descends, image });
    const before = git(remote, 'rev-parse', REF).trim();
    await writeFile(join(remote, 'hooks', 'pre-receive'), '#!/bin/sh\necho "declined by policy" >&2\nexit 1\n', { mode: 0o755 });

    const result = await publishLine(cellAt('a'), MAIN, [entry('report-v1', 'aaaa', 'r')], { descends, image });
    expect(result).toMatchObject({ kind: 'unreachable', detail: expect.stringMatching(/pre-receive hook declined.*declined by policy/) });
    expect(git(remote, 'rev-parse', REF).trim()).toBe(before);
  });

  it('reports the refused push when the remote cannot say where the line is after it', async () => {
    variancePrecondition('fixture', { remote: 'refuses' });
    const image = async (): Promise<Uint8Array> => ascii('png');
    await publishLine(cellAt('a'), MAIN, [entry('suite-v1/web', 'aaaa', 'web')], { descends, image });
    const gone = join(home, 'gone.git');
    await writeFile(
      join(remote, 'hooks', 'pre-receive'),
      `#!/bin/sh\necho "declined by policy" >&2\nmv "${remote}" "${gone}"\nexit 1\n`,
      { mode: 0o755 },
    );

    const result = await publishLine(cellAt('a'), MAIN, [entry('report-v1', 'aaaa', 'r')], { descends, image });
    expect(result).toMatchObject({ kind: 'unreachable', detail: expect.stringMatching(/pre-receive hook declined.*declined by policy/) });
  });

  it('tells nothing published from a remote that cannot be reached', async () => {
    variancePrecondition('fixture', { remote: 'unreachable' });
    expect(await readLine(cellAt('a'), MAIN)).toEqual({ kind: 'absent' });
    const gone = createGitLineCell({ url: `file://${join(home, 'nowhere.git')}`, gitDir: join(home, 'c') });
    expect(await readLine(gone, MAIN)).toMatchObject({ kind: 'unreachable' });
  });

  it('answers descent from the branch history alone, and says when it cannot', async () => {
    const first = commitOf('one');
    const second = commitOf('two', first);
    git(remote, 'update-ref', 'refs/heads/main', second);

    const descent = gitDescends({ url, gitDir: join(home, 'a') }, 'main');
    expect(await descent(second, first)).toBe(true);
    expect(await descent(first, second)).toBe(false);
    expect(await descent(first, first)).toBe(false);
    expect(await descent('f'.repeat(40), first)).toBeUndefined();
    expect(await gitDescends({ url, gitDir: join(home, 'b') }, 'gone')(second, first)).toBeUndefined();
  });
  it('keeps a mainline record at its commit as its own ref, lists it and drops it', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const one = 'a'.repeat(40);
    const two = 'b'.repeat(40);
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', one, 'one')], { descends, image });
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', two, 'two')], { descends, image });
    expect(git(remote, 'for-each-ref', '--format=%(refname)', 'refs/variance/at/').trim().split('\n'))
      .toEqual([`refs/variance/at/${one}/mainline/release/2.0`, `refs/variance/at/${two}/mainline/release/2.0`]);

    const reader = cellAt('b');
    const read = await readLine(reader, atCommit(MAIN, one));
    if ('kind' in read) throw new Error(read.kind);
    const found = findEntry(read.manifest, 'report-v1');
    if ('kind' in found) throw new Error(found.kind);
    expect(await read.entry(found)).toEqual(ascii('one'));

    const listed = await reader.commits!(MAIN);
    if (!Array.isArray(listed)) throw new Error('not listed');
    expect(listed.map((held) => held.commit).sort()).toEqual([one, two]);
    expect(listed.every((held) => Math.abs(held.written - Date.now()) < 60_000)).toBe(true);

    expect(await reader.drop!([atCommit(MAIN, one)])).toBe('dropped');
    expect(git(remote, 'for-each-ref', '--format=%(refname)', 'refs/variance/at/').trim())
      .toBe(`refs/variance/at/${two}/mainline/release/2.0`);
  });

  describe('a push from a cache that holds commits without their trees', () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const HELD = 12;
    let commits: string[] = [];
    /** Fetches git started by itself, for objects a partial clone left out, while `run` ran. */
    const fetchesOnDemand = async (run: () => Promise<unknown>): Promise<number> => {
      const trace = join(home, 'trace');
      vi.stubEnv('GIT_TRACE2_EVENT', trace);
      try {
        await run();
      } finally {
        vi.unstubAllEnvs();
      }
      return (await readFile(trace, 'utf8')).split('\n').filter((row) => /"child_start".*"fetch".*"--stdin"/.test(row)).length;
    };
    beforeEach(() => {
      commits = [];
      for (let index = 0; index < HELD; index += 1) commits.push(commitOf(`c${index}`, ...commits.slice(-1)));
    });

    it('fetches no tree of the mainline history it asked for the order of two records', async () => {
      git(remote, 'update-ref', 'refs/heads/release/2.0', commits.at(-1)!);
      commits.forEach((commit, index) => git(remote, 'update-ref', `refs/pull/${index}/head`, commit));
      await publishLine(cellAt('a'), MAIN, [entry('report-v1', commits[0]!, 'one', [IMAGE])], { descends, image });

      const history = gitDescends({ url, gitDir: join(home, 'b') }, MAIN.name);
      const fetches = await fetchesOnDemand(async () => {
        expect(await publishLine(cellAt('b'), MAIN, [entry('report-v1', commits[1]!, 'two', [IMAGE])], { descends: history, image }))
          .toMatchObject({ written: ['report-v1'] });
      });

      // The held manifest is the one object it reads that a line's fetch leaves out.
      expect(fetches).toBe(1);
    });

    it('fetches no tree of the kept records it listed', async () => {
      commits.forEach((commit) => git(remote, 'update-ref', `refs/variance/at/${commit}/mainline/release/2.0`, commitOf(commit)));
      await publishLine(cellAt('a'), { kind: 'branch', name: 'topic' }, [entry('report-v1', commits[0]!, 'one', [IMAGE])], { descends, image });
      const cell = cellAt('b');
      expect(await cell.commits!(MAIN)).toHaveLength(HELD);

      const fetches = await fetchesOnDemand(() =>
        publishLine(cell, { kind: 'branch', name: 'topic' }, [entry('report-v1', commits[1]!, 'two', [IMAGE])], { descends, image }));
      expect(fetches).toBe(1);
    });
  });

  it('lists what is kept at a commit once, whichever jobs wrote it', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const one = 'a'.repeat(40);
    await publishLine(cellAt('a'), MAIN, [entry('suite-v1/unit', one, 'unit')], { descends, image });
    await publishLine(cellAt('a'), MAIN, [entry('suite-v1/web', one, 'web')], { descends, image });
    const listed = await cellAt('b').commits!(MAIN);
    if (!Array.isArray(listed)) throw new Error('not listed');
    expect(listed.map((held) => held.commit)).toEqual([one]);
  });


  it('lists from the remote once within its reuse', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const [one, two] = ['a'.repeat(40), 'b'.repeat(40)];
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', one, 'one')], { descends, image });
    const reader = createGitLineCell({ url, gitDir: join(home, 'reader'), reuseMs: 60_000 });
    expect(await reader.commits!(MAIN)).toMatchObject([{ commit: one }]);
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', two, 'two')], { descends, image });

    expect(await reader.commits!(MAIN)).toMatchObject([{ commit: one }]);
    expect(await cellAt('fresh').commits!(MAIN)).toHaveLength(2);
  });

  it('lists what this cache published or dropped, inside the reuse', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const [one, two] = ['a'.repeat(40), 'b'.repeat(40)];
    const cell = createGitLineCell({ url, gitDir: join(home, 'a'), reuseMs: 60_000 });
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', one, 'one')], { descends, image });
    expect(await cell.commits!(MAIN)).toHaveLength(1);
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', two, 'two')], { descends, image });
    expect(await cell.commits!(MAIN)).toHaveLength(2);

    await cell.drop!([atCommit(MAIN, one)]);
    expect(await cell.commits!(MAIN)).toMatchObject([{ commit: two }]);
  });

  it('lists a record published while the listing before it was being fetched, inside the reuse', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const [one, two] = ['a'.repeat(40), 'b'.repeat(40)];
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', one, 'one')], { descends, image });
    // Holds the first listing's answer back, once the remote has given it, until `go` exists.
    const [slow, answered, go] = [join(home, 'slow.sh'), join(home, 'answered'), join(home, 'go')];
    await writeFile(slow, `#!/bin/sh\ngit-upload-pack "$@"\n: > '${answered}'\nuntil [ -e '${go}' ]; do sleep 0.02; done\n`, { mode: 0o755 });
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'remote.lines.uploadpack');
    vi.stubEnv('GIT_CONFIG_VALUE_0', slow);
    const cell = createGitLineCell({ url, gitDir: join(home, 'a'), reuseMs: 60_000 });
    const listing = cell.commits!(MAIN);
    try {
      await vi.waitFor(() => access(answered), { timeout: 5_000 });
      vi.unstubAllEnvs();
      await publishLine(cellAt('a'), MAIN, [entry('report-v1', two, 'two')], { descends, image });
    } finally {
      vi.unstubAllEnvs();
      await writeFile(go, '');
    }

    expect(await listing).toHaveLength(1);
    expect(await cell.commits!(MAIN)).toHaveLength(2);
  });

  it('answers a reader while another process is still making the repository', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', 'a'.repeat(40), 'one')], { descends, image });
    // The first `git init` writes the file git writes first, then waits until `go` exists.
    const [bin, started, go] = [join(home, 'bin'), join(home, 'started'), join(home, 'go')];
    await mkdir(bin);
    await writeFile(join(bin, 'git'), `#!/bin/sh
if [ "$1" = init ] && mkdir '${started}' 2>/dev/null; then
  for made in "$@"; do :; done
  mkdir -p "$made"; echo 'ref: refs/heads/main' > "$made/HEAD"; : > '${started}/HEAD'
  until [ -e '${go}' ]; do sleep 0.02; done
fi
PATH="\${PATH#*:}" exec git "$@"
`, { mode: 0o755 });
    vi.stubEnv('PATH', `${bin}:${process.env['PATH'] ?? ''}`);
    const first = cellAt('fresh').commits!(MAIN);
    try {
      await vi.waitFor(() => access(join(started, 'HEAD')), { timeout: 5_000 });
      expect(await cellAt('fresh').commits!(MAIN)).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
      await writeFile(go, '');
    }
    expect(await first).toHaveLength(1);
  });

  it('publishes and answers descent while another process holds the configuration', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const first = commitOf('one');
    const second = commitOf('two', first);
    git(remote, 'update-ref', 'refs/heads/release/2.0', second);
    for (const repository of [join(home, 'a'), join(home, 'a', 'variance-lines')]) {
      execFileSync('git', ['init', '--bare', '-q', repository]);
      await writeFile(join(repository, 'config.lock'), '');
    }

    const history = gitDescends({ url, gitDir: join(home, 'a') }, MAIN.name);
    expect(await history(second, first)).toBe(true);
    expect(await publishLine(cellAt('a'), MAIN, [entry('report-v1', second, 'two')], { descends: history, image }))
      .toMatchObject({ written: ['report-v1'] });
  });

  it('drops more lines than one push names', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const one = 'a'.repeat(40);
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', one, 'one')], { descends, image });
    const record = git(remote, 'rev-parse', `refs/variance/at/${one}/mainline/release/2.0`).trim();
    const refs = Array.from({ length: 1201 }, (_, index) => `refs/variance/at/${index.toString(16).padStart(40, '0')}/mainline/release/2.0`);
    execFileSync('git', ['--git-dir', remote, 'update-ref', '--stdin'], { input: refs.map((ref) => `create ${ref} ${record}\n`).join('') });
    const reader = cellAt('b');
    const listed = await reader.commits!(MAIN);
    if (!Array.isArray(listed)) throw new Error('not listed');
    expect(listed).toHaveLength(1202);

    expect(await reader.drop!(listed.map((held) => atCommit(MAIN, held.commit)))).toBe('dropped');
    expect(git(remote, 'for-each-ref', 'refs/variance/at/').trim()).toBe('');
  });

  it('drops what another purge removed first', async () => {
    const image = async (): Promise<Uint8Array> => ascii('png');
    const one = 'a'.repeat(40);
    await publishLine(cellAt('a'), MAIN, [entry('report-v1', one, 'one')], { descends, image });
    const late = cellAt('b');
    await late.commits!(MAIN);
    expect(await cellAt('a').drop!([atCommit(MAIN, one)])).toBe('dropped');

    expect(await late.drop!([atCommit(MAIN, one)])).toBe('dropped');
    expect(await late.commits!(MAIN)).toEqual([]);
  });
});

describe('headerEnv', () => {
  const URL = 'https://github.com/Variance-Authority/variance-authority';
  const HEADER = 'AUTHORIZATION: basic dG9rZW4=';
  const given = (key: string, value = HEADER): NodeJS.ProcessEnv => ({
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: key,
    GIT_CONFIG_VALUE_0: value,
  });
  const added = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_1: 'http.extraheader', GIT_CONFIG_VALUE_1: HEADER };

  it('does not give git a header the environment already gives it for the share URL', () => {
    expect(headerEnv(HEADER, URL, given('http.https://github.com/.extraheader'))).toEqual({});
    expect(headerEnv(HEADER, URL, given('http.extraHeader'))).toEqual({});
    expect(headerEnv(HEADER, URL, {})).toEqual({
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'http.extraheader',
      GIT_CONFIG_VALUE_0: HEADER,
    });
  });

  it('gives it when the same value sits under another URL or another key', () => {
    expect(headerEnv(HEADER, URL, given('http.https://other.example/.extraheader'))).toEqual(added);
    expect(headerEnv(HEADER, URL, given('http.https://github.com/Variance.extraheader'))).toEqual(added);
    expect(headerEnv(HEADER, URL, given('core.sshCommand'))).toEqual(added);
    expect(headerEnv(HEADER, URL, given('http.https://github.com/.extraheader', 'AUTHORIZATION: basic b3RoZXI='))).toEqual(added);
  });
});
