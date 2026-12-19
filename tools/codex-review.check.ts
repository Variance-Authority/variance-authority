import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { invocation, leaks, parts, places, reached, sealed, unquoted, unreviewed } from './codex-review.mjs';

const checkout = dirname(dirname(fileURLToPath(import.meta.url)));
const git = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
const left: string[] = [];
/** A run's log line for a command that printed the diff of src/a.ts, as Codex writes one. */
const READ = `echo '{"item":{"type":"command_execution","command":"cat diff/src/a.ts.diff","aggregated_output":"diff --git a/src/a.ts b/src/a.ts"}}'`;
/** What the command says of the stub's file the repository marks generated. */
const GENERATED = 'Not reviewed, marked generated: pins/ (1 file).\n';

/** The command itself, against a `codex` that runs `body` and a `gh` that answers for a pull request of one file. */
const review = (body: string, codexHome?: string, pull: { said?: string; head?: boolean; big?: boolean } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'codex-review-check-'));
  left.push(root);
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const login = join(root, codexHome ?? '.codex');
  mkdirSync(login);
  writeFileSync(join(login, 'auth.json'), '{}');
  writeFileSync(join(login, 'memories_1.sqlite'), '');
  const stub = (name: string, script: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${script}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  stub('gh', [
    'case "$2" in',
    `  view) echo '{"number":1,"baseRefOid":"9f8e7d","headRefOid":"0a1b2c","url":"https://github.com/o/r/pull/1","title":"fix: one","body":"${pull.said ?? 'Closes #2'}","files":[{"path":"src/a.ts"}]}' ;;`,
    // GitHub's diff API refuses a diff past 20,000 lines; the stage never asks it.
    '  diff) echo "could not find pull request diff: HTTP 406: Sorry, the diff exceeded the maximum number of lines (20000)" >&2; exit 1 ;;',
    'esac',
  ].join('\n'));
  // GitHub's side of the fetch: the head of the pull request, one file of it.
  stub('git', [
    'echo "$*" >> "$(dirname "$0")/../git.log"',
    'case "$1" in',
    '  init) for last; do :; done; mkdir -p "$last" ;;',
    ...(pull.head === false ? ['  -C) [ "$3" = fetch ] && echo "fatal: couldn\'t find remote ref 0a1b2c" >&2 && exit 128 ;;'] : []),
    '  -C) case "$3" in',
    '    checkout) mkdir -p "$2/src" && echo head > "$2/src/a.ts" ;;',
    // Two files of code, the larger first, and a small one the repository marks generated.
    '    diff) for last; do :; done; [ "$last" = 9f8e7d...0a1b2c ] || exit 1',
    `      if [ "$5" = --numstat ]; then for row in "${pull.big ? 2000 : 40}\\t2\\tsrc/a.ts" "3\\t0\\tsrc/b.ts" "1\\t1\\tpins/p.json"; do printf "$row\\0"; done`,
    '      else printf \'diff --git a/src/a.ts b/src/a.ts\\n+a\\ndiff --git a/src/b.ts b/src/b.ts\\n+b\\ndiff --git a/pins/p.json b/pins/p.json\\n+p\\n\'; fi ;;',
    '    check-attr) cat > /dev/null; for word in src/a.ts linguist-generated unspecified src/b.ts linguist-generated unspecified pins/p.json linguist-generated set; do printf "%s\\0" "$word"; done ;;',
    '  esac ;;',
    `  *) exec ${git} "$@" ;;`,
    'esac',
  ].join('\n'));
  stub('codex', `while [ $# -gt 1 ]; do [ "$1" = -o ] && out=$2; shift; done\n${body}`);
  const run = spawnSync(process.execPath, [join(checkout, 'tools/codex-review.mjs'), '1'], {
    cwd: checkout,
    encoding: 'utf8',
    env: {
      ...process.env,
      CODEX_HOME: codexHome && login,
      GH_TOKEN: 'of-the-caller',
      // `HOME` moves the login and git's global config with it, the trust of a
      // checkout another user owns, as in the merge queue's container. The
      // command scope survives the move and needs no guess at where that was.
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'safe.directory',
      GIT_CONFIG_VALUE_0: '*',
      HOME: root,
      PATH: `${bin}:${process.env.PATH}`,
    },
  });
  const kept = /\/tmp\/review-[^/]+/.exec(run.stderr)?.[0];
  if (kept) left.push(kept);
  return run;
};

afterEach(() => {
  for (const path of left.splice(0)) rmSync(path, { recursive: true, force: true });
});

/**
 * A Codex review counts only when it knew nothing but the pull request. What
 * it could learn from its environment, and what its log shows it did learn,
 * are the two sides of that.
 */
describe('the Codex run', () => {
  it('is asked for the review of the pull request it is handed, and nothing else', () => {
    expect(invocation('https://github.com/o/r/pull/1', '/tmp/r/out.md', ['src/b.ts', 'src/a.ts']).at(-1)).toBe(
      'Review the pull request https://github.com/o/r/pull/1. Its title and description are in pr.md, and its head is checked out in repo/. pr.files lists every file it changes, with the lines added and removed. The diff of each against the base is diff/<its path>.diff. This run reviews 2 of them: src/b.ts, src/a.ts. Read the diff of each and the code around the change in repo/, and report what you find. End with any of them you did not read, so the review says what it covers.',
    );
  });

  it('asks for terra', () => {
    const args = invocation('u', 'o', ['f']);
    expect(args[args.indexOf('-m') + 1]).toBe('gpt-6.1-terra');
  });

  it('ignores the configuration, rules, plugins and apps of whoever started it', () => {
    const args = invocation('u', 'o', ['f']);
    expect(args).toEqual(expect.arrayContaining(['--ignore-user-config', '--ignore-rules', '--ephemeral']));
    expect(args.filter((_, i) => args[i - 1] === '--disable')).toEqual(['plugins', 'apps']);
  });

  it('holds no GitHub or git credential, temporary directory or agent variable', () => {
    const env = sealed('/tmp/r/home', '/tmp/r/codex', '/Applications/Codex/codex');
    expect(Object.keys(env).sort()).toEqual(['CODEX_HOME', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_TERMINAL_PROMPT', 'HOME', 'PATH']);
    expect(env.HOME).toBe('/tmp/r/home');
  });

  it('finds what ships beside its own binary first', () => {
    expect(sealed('h', 'c', '/Applications/Codex/codex').PATH.split(':')[0]).toBe('/Applications/Codex');
  });
});

describe('the command', () => {
  it('prints the review of a run that read the pull request', () => {
    const run = review(`${READ}; echo 'one finding' > "$out"`);
    expect(run.stdout).toContain('one finding');
    expect(run.status).toBe(0);
  });

  it('gives the run the login and nothing else of the home it came from', () => {
    const run = review(`${READ}; ls -A "$CODEX_HOME" > "$out"`);
    expect(run.stdout).toBe(`auth.json\n\n${GENERATED}`);
  });

  it('finds the login where the caller keeps it', () => {
    const run = review(`${READ}; cat "$CODEX_HOME/auth.json" > "$out"`, 'elsewhere');
    expect(run.stdout).toBe(`{}\n\n${GENERATED}`);
  });

  it('starts the run in a directory that holds the pull request and nothing else, with nothing of the caller\'s environment', () => {
    const run = review(`${READ}; { pwd; ls -A; env; } > "$out"`);
    expect(run.stdout).toMatch(/\/tmp\/review-[^/]+\/work-1\ndiff\npr\.files\npr\.md\nrepo\n/);
    expect(run.stdout).not.toContain('GH_TOKEN');
  });

  // Its sandbox holds no GitHub login, and git there finds no repository: handed a URL, it read nothing.
  it('hands the run the pull request: its title and body, its diff, and its head checked out from GitHub', () => {
    const run = review(`${READ}; { cat pr.md diff/src/a.ts.diff repo/src/a.ts; } > "$out"`);
    expect(run.status).toBe(0);
    expect(run.stdout).toBe(`# fix: one\n\nCloses #2\ndiff --git a/src/a.ts b/src/a.ts\n+a\nhead\n\n${GENERATED}`);
  });

  it('stages the diff from the fetched base and head where GitHub\'s diff API refuses it as too large', () => {
    const run = review(`${READ}; cat diff/src/b.ts.diff > "$out"`);
    expect(run.stderr).toBe('');
    expect(run.stdout).toBe(`diff --git a/src/b.ts b/src/b.ts\n+b\n\n${GENERATED}`);
  });

  // A diff read whole is cut where the run's tools cut output: 66,000 lines of pins hid the code on #2787.
  it('lists every changed file, the smallest first and the generated ones last, beside one diff per file', () => {
    const run = review(`${READ}; { cat pr.files; cat diff/pins/p.json.diff; [ -e pr.diff ] || echo 'no pr.diff'; } > "$out"`);
    expect(run.stderr).toBe('');
    expect(run.stdout).toBe([
      '+3 -0\tsrc/b.ts',
      '+40 -2\tsrc/a.ts',
      '+1 -1\tpins/p.json (generated)',
      'diff --git a/pins/p.json b/pins/p.json',
      '+p',
      'no pr.diff',
      '',
      GENERATED,
    ].join('\n'));
  });

  it('splits a pull request larger than one run reads among runs, each naming the files it reviews', () => {
    const run = review(`echo "{\\"item\\":{\\"type\\":\\"command_execution\\",\\"aggregated_output\\":\\"diff --git a/$(echo "$*" | grep -o 'src/[ab]\\.ts' | head -1) b/$(echo "$*" | grep -o 'src/[ab]\\.ts' | head -1)\\"}}"; echo "reviewed $(echo "$*" | grep -o 'reviews .*: [^.]*')" > "$out"`, undefined, { big: true });
    expect(run.stderr).toBe('');
    expect(run.stdout).toBe([
      '### src/b.ts',
      '',
      'reviewed reviews one of them: src/b',
      '',
      '### src/a.ts',
      '',
      'reviewed reviews one of them: src/a',
      '',
      GENERATED,
    ].join('\n'));
  });

  it('hands each run the pull request as it was fetched, whatever an earlier run wrote', () => {
    const run = review(`echo "{\\"item\\":{\\"type\\":\\"command_execution\\",\\"aggregated_output\\":\\"diff --git a/$(echo "$*" | grep -o 'src/[ab]\\.ts' | head -1) b/$(echo "$*" | grep -o 'src/[ab]\\.ts' | head -1)\\"}}"; grep -c written pr.md > "$out"; echo written >> pr.md`, undefined, { big: true });
    expect(run.stdout).toBe(['### src/b.ts', '', '0', '', '### src/a.ts', '', '0', '', GENERATED].join('\n'));
  });

  it('fetches the base and the head from GitHub, not from a checkout of this machine', () => {
    const run = review(`${READ}; echo 'one finding' > "$out"`);
    expect(run.status).toBe(0);
    const fetched = readFileSync(join(left[0]!, 'git.log'), 'utf8');
    expect(fetched).toMatch(/fetch .*https:\/\/github\.com\/o\/r\.git 9f8e7d 0a1b2c/);
    expect(fetched).not.toContain(checkout);
  });

  it('refuses a run whose log names a checkout, and prints no review', () => {
    const run = review(`echo '{"item":{"type":"command_execution","command":"cat diff/src/a.ts.diff # ${checkout}","aggregated_output":"diff --git a/src/a.ts b/src/a.ts"}}'; echo 'one finding' > "$out"`);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(checkout);
    expect(run.stdout).toBe('');
  });

  it('passes a run that names a place of ours the pull request itself quotes', () => {
    const run = review(`echo '{"item":{"type":"command_execution","command":"cat diff/src/a.ts.diff # ${checkout}","aggregated_output":"diff --git a/src/a.ts b/src/a.ts"}}'; echo 'one finding' > "$out"`, undefined, { said: `Measured in ${checkout}` });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('one finding');
  });

  it('makes no review, and says why, when the pull request cannot be staged', () => {
    const run = review(`${READ}; echo 'one finding' > "$out"`, undefined, { head: false });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("review:codex: no review made: the pull request could not be staged for the run: fatal: couldn't find remote ref 0a1b2c");
    expect(run.stdout).toBe('');
  });

  it('refuses a run that exited clean without reaching the pull request', () => {
    const run = review(`echo 'Could not resolve host: github.com'; echo 'no problems found' > "$out"`);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('no review made');
    expect(run.stdout).toBe('');
  });

  it('refuses a run that failed', () => {
    const run = review(`${READ}; echo 'one finding' > "$out"; exit 3`);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('codex exited with 3');
    expect(run.stdout).toBe('');
  });

  it.each([
    ['wrote no file', `${READ}`],
    ['wrote an empty file', `${READ}; : > "$out"`],
  ])('refuses a run that %s, which would read as no findings', (_, body) => {
    const run = review(body);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('codex wrote no review');
    expect(run.stdout).toBe('');
  });

  it('is the script the outer loop names', () => {
    const read = (path: string) => readFileSync(join(checkout, path), 'utf8');
    expect(JSON.parse(read('package.json')).scripts['review:codex']).toBe('node tools/codex-review.mjs');
    for (const page of ['AGENTS.md', '.agents/references/outer-loop.md']) expect(read(page)).toContain('yarn review:codex <n>');
  });
});

describe('splitting the review among runs', () => {
  it('fills each run up to its budget, in the order listed, and gives a larger file a run of its own', () => {
    const files = [{ path: 'a', lines: 2 }, { path: 'b', lines: 3 }, { path: 'c', lines: 9 }, { path: 'd', lines: 1 }];
    expect(parts(files, { lines: 5, files: 9 })).toEqual([['a', 'b'], ['c'], ['d']]);
  });

  it('gives a run no more files than its budget, however small they are', () => {
    const files = ['a', 'b', 'c'].map((path) => ({ path, lines: 1 }));
    expect(parts(files, { lines: 99, files: 2 })).toEqual([['a', 'b'], ['c']]);
  });

  it('names the files no run reviews by their directory', () => {
    expect(unreviewed(['p/__pins__/a.json', 'p/__pins__/b.json', 'q/c.json'])).toBe('p/__pins__/ (2 files), q/ (1 file)');
  });
});

describe('reaching the pull request', () => {
  it('is a log in which a command printed the diff of one of its files, however it was spelled', () => {
    const loop = '{"item":{"type":"command_execution","command":"for f in src/a.ts; do cat diff/$f.diff; done","aggregated_output":"diff --git a/src/a.ts b/src/a.ts\\n+a"}}';
    expect(reached(loop, [{ path: 'src/b.ts' }, { path: 'src/a.ts' }])).toBe(true);
  });

  it('is a log in which git printed the diff of a path it quotes', () => {
    const repo = mkdtempSync(join(tmpdir(), 'codex-review-quoted-'));
    const git = (...args: string[]) => spawnSync('git', ['-C', repo, '-c', 'core.quotePath=true', ...args], { encoding: 'utf8' }).stdout;
    git('init', '-q');
    writeFileSync(join(repo, 'café.ts'), 'a\n');
    git('add', '-N', 'café.ts');
    const printed = git('diff');
    rmSync(repo, { recursive: true, force: true });
    const log = JSON.stringify({ item: { type: 'command_execution', command: 'git diff', aggregated_output: printed } });
    expect(reached(log, [{ path: 'café.ts', header: printed.split('\n', 1)[0] }])).toBe(true);
  });

  it('is not a log that listed the files and read none of them', () => {
    const listing = '{"item":{"type":"command_execution","command":"cat pr.files","aggregated_output":"+1 -0\\tsrc/a.ts diff/src/a.ts.diff"}}';
    expect(reached(listing, [{ path: 'src/a.ts' }])).toBe(false);
  });

  it('is not a log that names none', () => {
    expect(reached('Could not resolve host: github.com', [{ path: 'src/a.ts' }])).toBe(false);
  });
});

describe('the leak check', () => {
  it('names each place of ours the log mentions', () => {
    const log = '{"command":"cat /Users/me/dev/repo/AGENTS.md"}';
    expect(leaks(log, ['/Users/me/dev/repo', '/tmp/scratch'])).toEqual(['/Users/me/dev/repo']);
  });

  it('counts a directory whose name spells a checkout, which a run can decode back to it', () => {
    const log = '{"command":"ls /private/tmp/agent/-Users-me-dev-repo/scratch"}';
    expect(leaks(log, places(['/Users/me/dev/repo']))).toEqual(['-Users-me-dev-repo']);
  });

  it('passes the system temporary directory, which tools a run starts name on their own', () => {
    const log = "git: error: couldn't create cache file '/var/folders/p_/T/xcrun_db-x'";
    expect(leaks(log, places(['/Users/me/dev/repo']))).toEqual([]);
  });

  it('leaves out a place the pull request quotes', () => {
    expect(unquoted(['/Users/me/dev/repo', '/tmp/scratch'], 'measured in /Users/me/dev/repo')).toEqual(['/tmp/scratch']);
  });

  it('passes a log that read the repository from the pull request', () => {
    expect(leaks('{"command":"cat /tmp/review-x/work/repo/AGENTS.md"}', ['/Users/me/dev/repo'])).toEqual([]);
  });
});
