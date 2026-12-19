/**
 * `yarn review:codex <n>`: a contextless review of an open pull request by
 * another model family (validate and correct, "Codex"). It prints the review
 * and posts nothing. A run counts only when it knew nothing but the pull
 * request and read it, so a log that names a checkout of this repository, or
 * no file of the pull request, fails it.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL = 'gpt-6.1-terra';
const EFFORT = 'medium';
/** Where the ChatGPT desktop app keeps the CLI, which it does not put on `PATH`. */
const APP = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
const PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
/** What the run is handed, beside each other in the directory it starts in. */
const STAGED = { said: 'pr.md', files: 'pr.files', diffs: 'diff', head: 'repo' };
/** Not the caller's temporary directory, whose path can spell this checkout's. */
const NEUTRAL = '/tmp/review-';

/**
 * The arguments of one run. The prompt names the pull request and the files
 * staged for it: the sandbox holds no GitHub login, so a run handed a URL alone reads nothing.
 */
export const invocation = (url, out, part) => [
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
  `Review the pull request ${url}. Its title and description are in ${STAGED.said}, and its head is checked out in ${STAGED.head}/. `
    + `${STAGED.files} lists every file it changes, with the lines added and removed. The diff of each against the base is ${STAGED.diffs}/<its path>.diff. `
    + `This run reviews ${part.length === 1 ? 'one of them' : `${part.length} of them`}: ${part.join(', ')}. `
    + `Read the diff of each and the code around the change in ${STAGED.head}/, and report what you find. `
    + 'End with any of them you did not read, so the review says what it covers.',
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

/** The changed lines and the files one run reviews: a run handed more stops early and says it read a few. */
const PART = { lines: 1500, files: 15 };

/**
 * The files each run reviews, in the order listed: as many as fit in `PART`'s
 * changed lines and files, and a file larger than that alone.
 */
export const parts = (files, budget = PART) => {
  const split = [];
  let lines = Infinity;
  for (const file of files) {
    if (lines + file.lines > budget.lines || split.at(-1).length === budget.files) {
      split.push([]);
      lines = 0;
    }
    split.at(-1).push(file.path);
    lines += file.lines;
  }
  return split;
};

/** The files no run reviews, by directory: the ones the repository marks generated. */
export const unreviewed = (paths) => {
  const counts = new Map();
  for (const path of paths) {
    const directory = `${dirname(path)}/`;
    counts.set(directory, (counts.get(directory) ?? 0) + 1);
  }
  return [...counts].map(([directory, count]) => `${directory} (${count} ${count === 1 ? 'file' : 'files'})`).join(', ');
};

/** The places a run's log names. */
export const leaks = (log, places) => places.filter((place) => log.includes(place));

/**
 * Whether a run read the files it was handed: what a command it ran printed
 * holds the diff of one, however the command was spelled. A listing of the pull
 * request's files names every path and prints no diff.
 */
export const reached = (log, files) => {
  const printed = log.split('\n').flatMap((line) => {
    try {
      const { item } = JSON.parse(line);
      return item?.type === 'command_execution' && typeof item.aggregated_output === 'string' ? [item.aggregated_output] : [];
    } catch {
      return [];
    }
  });
  return files.some(({ path }) => printed.some((output) => [`diff --git a/${path} `, `diff --git "a/${cQuoted(path)}" `].some((header) => output.includes(header))));
};

const ESCAPES = { 7: 'a', 8: 'b', 9: 't', 10: 'n', 11: 'v', 12: 'f', 13: 'r', 34: '"', 92: '\\' };

/** A path as git writes it in a header when `core.quotePath` is on, its default: a byte outside printable ASCII as octal. */
const cQuoted = (path) => [...Buffer.from(path)].map((byte) => (ESCAPES[byte] ? `\\${ESCAPES[byte]}` : byte < 32 || byte > 126 ? `\\${byte.toString(8).padStart(3, '0')}` : String.fromCharCode(byte))).join('');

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
  const git = (args, input) => execFileSync('git', args, { env, encoding: 'utf8', maxBuffer: 1 << 30, input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
  git(['init', '-q', '--template=', repo]);
  // Both tips with their history, to reach where they part, and no blob until a checkout or the diff reads it.
  git(['-C', repo, 'fetch', '-q', '--filter=blob:none', origin, baseRefOid, headRefOid]);
  git(['-C', repo, 'checkout', '-q', headRefOid]);
  const said = `# ${title}\n\n${body}\n`;
  // The diff GitHub shows, from git: its API refuses one past 20,000 lines.
  const range = `${baseRefOid}...${headRefOid}`;
  const counts = git(['-C', repo, 'diff', '--no-renames', '--numstat', '-z', range]).split('\0').filter(Boolean).map((row) => {
    const [added, removed, path] = row.split('\t');
    return { added, removed, path };
  });
  const texts = git(['-C', repo, 'diff', '--no-renames', range]).split(/^(?=diff --git )/mu).filter(Boolean);
  if (texts.length !== counts.length) throw new Error(`git listed ${counts.length} changed files and printed ${texts.length} diffs`);
  // Marked generated by the head's attributes or the base's, so a rule the mainline added reaches a branch cut before it.
  const generated = new Set();
  for (const source of [[], ['--source', baseRefOid]]) {
    const marked = git(['-C', repo, 'check-attr', ...source, '-z', '--stdin', 'linguist-generated'], counts.map(({ path }) => `${path}\0`).join('')).split('\0');
    for (let at = 0; at + 2 < marked.length; at += 3) if (marked[at + 2] === 'set') generated.add(marked[at]);
  }
  // A diff read whole is cut where the run's tools cut output, so each file's is its own, the code read first.
  const listed = counts.map((file, at) => ({ ...file, lines: (Number(file.added) || 0) + (Number(file.removed) || 0), text: texts[at], generated: generated.has(file.path) }))
    .sort((a, b) => Number(a.generated) - Number(b.generated) || a.lines - b.lines);
  for (const { path, text } of listed) {
    const file = join(work, STAGED.diffs, `${path}.diff`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  writeFileSync(join(work, STAGED.said), said);
  writeFileSync(join(work, STAGED.files), listed.map(({ added, removed, path, generated: made }) => `+${added} -${removed}\t${path}${made ? ' (generated)' : ''}\n`).join(''));
  return { staged: said + texts.join(''), listed };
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
  const [work, home, codexHome] = ['work', 'home', 'codex'].map((name) => join(root, name));
  for (const directory of [work, home, codexHome]) mkdirSync(directory);
  let staging;
  try {
    staging = stage(work, pull);
  } catch (error) {
    fail(`no review made: the pull request could not be staged for the run: ${String(error.stderr || error.message).trim()}`);
  }
  const { staged, listed } = staging;
  // A link, not a copy: a refreshed login has to reach the file the owner's next run reads.
  symlinkSync(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json'), join(codexHome, 'auth.json'));
  const quoted = unquoted(places(checkouts()), staged);
  const split = parts(listed.filter((file) => !file.generated));
  if (split.length === 0) fail('no review made: every file the pull request changes is marked generated.');
  const reviews = split.map((part, at) => {
    const [out, logged] = [`review-${at + 1}.md`, `run-${at + 1}.jsonl`].map((name) => join(root, name));
    // Each run its own copy: a run may write in its workspace, and the next reads the pull request as it was fetched.
    const own = join(root, `work-${at + 1}`);
    cpSync(work, own, { recursive: true, verbatimSymlinks: true });
    const log = openSync(logged, 'w');
    const run = spawnSync(codex, invocation(pull.url, out, part), {
      cwd: own,
      env: sealed(home, codexHome, codex),
      stdio: ['ignore', log, log],
    });
    closeSync(log);
    if (run.status !== 0) fail(`codex exited with ${run.error?.message ?? run.status ?? run.signal}; its log is ${logged}.`);
    const text = readFileSync(logged, 'utf8');
    const named = leaks(text, quoted);
    if (named.length > 0) fail(`the run does not count, its log names ${named.join(', ')}: ${logged}.`);
    if (!reached(text, part.map((path) => ({ path })))) fail(`no review made: the run read the diff of none of ${part.join(', ')}: ${logged}.`);
    const review = existsSync(out) ? readFileSync(out, 'utf8').trim() : '';
    if (!review) fail(`codex wrote no review; its log is ${logged}.`);
    return split.length === 1 ? review : `### ${part.join(', ')}\n\n${review}`;
  });
  const generated = listed.filter((file) => file.generated).map((file) => file.path);
  if (generated.length > 0) reviews.push(`Not reviewed, marked generated: ${unreviewed(generated)}.`);
  console.log(reviews.join('\n\n'));
  rmSync(root, { recursive: true });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
