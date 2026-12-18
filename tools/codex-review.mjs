/**
 * `yarn review:codex <n>`: a contextless review of an open pull request by
 * another model family (validate and correct, "Codex"). It prints the review
 * and posts nothing. A run counts only when it knew nothing but the pull
 * request and read it, so a log that names a checkout of this repository, or
 * no file of the pull request, fails it.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL = 'gpt-6.1-terra';
const EFFORT = 'medium';
/** Where the ChatGPT desktop app keeps the CLI, which it does not put on `PATH`. */
const APP = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
const PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
/** What the run is handed, beside each other in the directory it starts in. */
const STAGED = { said: 'pr.md', diff: 'pr.diff', head: 'repo' };
/** Not the caller's temporary directory, whose path can spell this checkout's. */
const NEUTRAL = '/tmp/review-';

/**
 * The arguments of one run. The prompt names the pull request and the files
 * staged for it: the sandbox holds no GitHub login, so a run handed a URL alone reads nothing.
 */
export const invocation = (url, out) => [
  'exec',
  '--ignore-user-config',
  '--ignore-rules',
  '--ephemeral',
  '--skip-git-repo-check',
  '--disable',
  'plugins',
  '--disable',
  'apps',
  '-m',
  MODEL,
  '-c',
  `model_reasoning_effort=${EFFORT}`,
  '-s',
  'workspace-write',
  '-c',
  'sandbox_workspace_write.network_access=true',
  '--json',
  '-o',
  out,
  `Review the pull request ${url}. Its title and description are in ${STAGED.said}, its diff against its base in ${STAGED.diff}, and its head is checked out in ${STAGED.head}/.`,
];

/** The run's whole environment: built, not filtered, so nothing of the caller's reaches it. */
export const sealed = (home, codexHome, codex) => ({
  PATH: `${dirname(codex)}:${PATH}`,
  HOME: home,
  CODEX_HOME: codexHome,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
});

/** The places a run's log names. */
export const leaks = (log, places) => places.filter((place) => log.includes(place));

/** Whether a run read the pull request it was handed: a review that did names a file of it, one that read nothing names none. */
export const reached = (log, files) => files.some(({ path }) => log.includes(path));

/** A checkout's path, and the same path as a directory name: an agent's session directory spells the checkout it runs in. */
export const places = (checkouts) => checkouts.flatMap((path) => [path, path.replaceAll('/', '-')]);

const checkouts = () =>
  execFileSync('git', ['worktree', 'list', '--porcelain'], { encoding: 'utf8' })
    .split('\n')
    .flatMap((line) => (line.startsWith('worktree ') ? [line.slice('worktree '.length)] : []));

const binary = () => {
  const found = spawnSync('which', ['codex'], { encoding: 'utf8' }).stdout.trim();
  return found || (existsSync(APP) ? APP : undefined);
};

/**
 * What the run reads, put in `work` before it starts: the head `gh pr view`
 * resolved, fetched from GitHub, never a local checkout, whose path the leak
 * check refuses; and the title, body and diff of the same pull request.
 */
const stage = (work, { baseRefOid, headRefOid, url, title, body }) => {
  const repo = join(work, STAGED.head);
  const origin = `${url.replace(/\/pull\/\d+$/u, '')}.git`;
  // No template, whose hooks the run could find, and no repository a variable of the caller's names.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'].includes(name)));
  const git = (...args) => execFileSync('git', args, { env, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '--template=', repo);
  // Both tips with their history, to reach where they part, and no blob until a checkout or the diff reads it.
  git('-C', repo, 'fetch', '-q', '--filter=blob:none', origin, baseRefOid, headRefOid);
  git('-C', repo, 'checkout', '-q', headRefOid);
  const said = `# ${title}\n\n${body}\n`;
  // The diff GitHub shows, from git: its API refuses one past 20,000 lines.
  const diff = git('-C', repo, 'diff', `${baseRefOid}...${headRefOid}`);
  writeFileSync(join(work, STAGED.said), said);
  writeFileSync(join(work, STAGED.diff), diff);
  return said + diff;
};

/** The places of ours the pull request's own text does not quote: a run that reads it names them without a leak. */
export const unquoted = (places, staged) => places.filter((place) => !staged.includes(place));

const fail = (reason) => {
  console.error(`review:codex: ${reason}`);
  process.exit(1);
};

const main = () => {
  const codex = binary();
  if (!codex) fail(`no review made: no codex on PATH or at ${APP}.`);
  const pull = JSON.parse(execFileSync('gh', ['pr', 'view', ...process.argv.slice(2), '--json', 'baseRefOid,headRefOid,url,title,body,files'], { encoding: 'utf8' }));

  const root = mkdtempSync(NEUTRAL);
  const [work, home, codexHome, out, logged] = ['work', 'home', 'codex', 'review.md', 'run.jsonl'].map((name) => join(root, name));
  for (const directory of [work, home, codexHome]) mkdirSync(directory);
  let staged;
  try {
    staged = stage(work, pull);
  } catch (error) {
    fail(`no review made: the pull request could not be staged for the run: ${String(error.stderr || error.message).trim()}`);
  }
  // A link, not a copy: a refreshed login has to reach the file the owner's next run reads.
  symlinkSync(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json'), join(codexHome, 'auth.json'));
  const log = openSync(logged, 'w');
  const run = spawnSync(codex, invocation(pull.url, out), {
    cwd: work,
    env: sealed(home, codexHome, codex),
    stdio: ['ignore', log, log],
  });
  closeSync(log);

  if (run.status !== 0) fail(`codex exited with ${run.error?.message ?? run.status ?? run.signal}; its log is ${logged}.`);
  const text = readFileSync(logged, 'utf8');
  const named = leaks(text, unquoted(places(checkouts()), staged));
  if (named.length > 0) fail(`the run does not count, its log names ${named.join(', ')}: ${logged}.`);
  if (!reached(text, pull.files)) fail(`no review made: the log names no file of the pull request: ${logged}.`);
  const review = existsSync(out) ? readFileSync(out, 'utf8').trim() : '';
  if (!review) fail(`codex wrote no review; its log is ${logged}.`);
  console.log(review);
  rmSync(root, { recursive: true });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
