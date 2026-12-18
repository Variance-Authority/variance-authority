import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { invocation, leaks, places, reached, sealed, unquoted } from './codex-review.mjs';

const checkout = dirname(dirname(fileURLToPath(import.meta.url)));
const git = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
const left: string[] = [];

/** The command itself, against a `codex` that runs `body` and a `gh` that answers for a pull request of one file. */
const review = (body: string, codexHome?: string, pull: { said?: string; head?: boolean } = {}) => {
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
    '    diff) [ "$4" = 9f8e7d...0a1b2c ] && echo \'diff --git a/src/a.ts b/src/a.ts\' ;;',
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
    expect(invocation('https://github.com/o/r/pull/1', '/tmp/r/out.md').at(-1)).toBe(
      'Review the pull request https://github.com/o/r/pull/1. Its title and description are in pr.md, its diff against its base in pr.diff, and its head is checked out in repo/.',
    );
  });

  it('asks for terra', () => {
    const args = invocation('u', 'o');
    expect(args[args.indexOf('-m') + 1]).toBe('gpt-6.1-terra');
  });

  it('ignores the configuration, rules, plugins and apps of whoever started it', () => {
    const args = invocation('u', 'o');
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
    const run = review(`echo 'read src/a.ts'; echo 'one finding' > "$out"`);
    expect(run.stdout).toContain('one finding');
    expect(run.status).toBe(0);
  });

  it('gives the run the login and nothing else of the home it came from', () => {
    const run = review(`echo 'read src/a.ts'; ls -A "$CODEX_HOME" > "$out"`);
    expect(run.stdout.trim()).toBe('auth.json');
  });

  it('finds the login where the caller keeps it', () => {
    const run = review(`echo 'read src/a.ts'; cat "$CODEX_HOME/auth.json" > "$out"`, 'elsewhere');
    expect(run.stdout.trim()).toBe('{}');
  });

  it('starts the run in a directory that holds the pull request and nothing else, with nothing of the caller\'s environment', () => {
    const run = review(`echo 'read src/a.ts'; { pwd; ls -A; env; } > "$out"`);
    expect(run.stdout).toMatch(/\/tmp\/review-[^/]+\/work\npr\.diff\npr\.md\nrepo\n/);
    expect(run.stdout).not.toContain('GH_TOKEN');
  });

  // Its sandbox holds no GitHub login, and git there finds no repository: handed a URL, it read nothing.
  it('hands the run the pull request: its title and body, its diff, and its head checked out from GitHub', () => {
    const run = review(`echo 'read src/a.ts'; { cat pr.md pr.diff repo/src/a.ts; } > "$out"`);
    expect(run.status).toBe(0);
    expect(run.stdout).toBe('# fix: one\n\nCloses #2\ndiff --git a/src/a.ts b/src/a.ts\nhead\n');
  });

  it('stages the diff from the fetched base and head where GitHub\'s diff API refuses it as too large', () => {
    const run = review(`echo 'read src/a.ts'; cat pr.diff > "$out"`);
    expect(run.stderr).toBe('');
    expect(run.stdout).toBe('diff --git a/src/a.ts b/src/a.ts\n');
  });

  it('fetches the base and the head from GitHub, not from a checkout of this machine', () => {
    const run = review(`echo 'read src/a.ts'; echo 'one finding' > "$out"`);
    expect(run.status).toBe(0);
    const fetched = readFileSync(join(left[0]!, 'git.log'), 'utf8');
    expect(fetched).toMatch(/fetch .*https:\/\/github\.com\/o\/r\.git 9f8e7d 0a1b2c/);
    expect(fetched).not.toContain(checkout);
  });

  it('refuses a run whose log names a checkout, and prints no review', () => {
    const run = review(`echo 'read src/a.ts in ${checkout}'; echo 'one finding' > "$out"`);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(checkout);
    expect(run.stdout).toBe('');
  });

  it('passes a run that names a place of ours the pull request itself quotes', () => {
    const run = review(`echo 'read src/a.ts in ${checkout}'; echo 'one finding' > "$out"`, undefined, { said: `Measured in ${checkout}` });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('one finding');
  });

  it('makes no review, and says why, when the pull request cannot be staged', () => {
    const run = review(`echo 'read src/a.ts'; echo 'one finding' > "$out"`, undefined, { head: false });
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
    const run = review(`echo 'read src/a.ts'; echo 'one finding' > "$out"; exit 3`);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('codex exited with 3');
    expect(run.stdout).toBe('');
  });

  it.each([
    ['wrote no file', `echo 'read src/a.ts'`],
    ['wrote an empty file', `echo 'read src/a.ts'; : > "$out"`],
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

describe('reaching the pull request', () => {
  it('is a log that names one of its files', () => {
    expect(reached('{"text":"diff --git a/src/a.ts"}', [{ path: 'src/b.ts' }, { path: 'src/a.ts' }])).toBe(true);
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
