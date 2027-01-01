import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeGithubs, github, type Pull, type ReviewComment } from './github-comments.fake.ts';

/**
 * The action's poster for the edited files: at most one review comment per file
 * and project, put where the edit is and brought up to date by every later run.
 *
 * Driven as the action runs it, a process against a GitHub API, here a local one
 * that keeps the pull request in memory. What it may not do is half of it: talk
 * about a commit the branch has left, or touch what it did not write.
 */

const POSTER = join(resolve(import.meta.dirname, '..'), '.github/actions/variance/post-edits.mjs');
const MARKER = '<!-- variance-authority: pr-edit v1 project=storybook-case -->';
const GONE = `${MARKER}\nNo longer seen here.`;

const ONE_BLOCK = '@@ -1,4 +1,5 @@\n :root {\n-  --gap: 4px;\n+  --gap: 8px;\n+  --pad: 2px;\n }';
const TWO_BLOCKS = '@@ -1,5 +1,5 @@\n-a\n+b\n same\n same\n-c\n+d';

const made: string[] = [];

afterEach(async () => {
  await closeGithubs();
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
});

const edit = (path: string, text: string) => ({ path, body: `${MARKER}\n${text}` });

interface Run {
  readonly event?: object;
  /** The directory of the checkout the run was in, which is what its paths start at. */
  readonly from?: string;
}

/** One run at `ran`, the commit the event named. Resolves to what it printed. */
async function post(pull: Pull, comments: readonly ReturnType<typeof edit>[], ran = 'head', { event, from = '' }: Run = {}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'va-post-edits-'));
  made.push(dir);
  await writeFile(join(dir, 'edits.json'), JSON.stringify({ marker: MARKER, comments, gone: GONE, most: 3 }), 'utf8');
  await writeFile(join(dir, 'event.json'), JSON.stringify(event ?? { pull_request: { number: 7, head: { sha: ran } } }), 'utf8');
  spawnSync('git', ['init', '--quiet', dir]);
  await mkdir(join(dir, from), { recursive: true });
  const child = spawn('node', [POSTER, join(dir, 'edits.json')], {
    cwd: join(dir, from),
    env: {
      PATH: process.env['PATH'],
      GITHUB_API_URL: pull.url,
      GITHUB_EVENT_PATH: join(dir, 'event.json'),
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 'token',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let out = '';
  child.stdout.on('data', (chunk: Buffer) => {
    out += chunk.toString('utf8');
  });
  // The docket holds all of it, so nothing here may turn the check red.
  expect(await new Promise((done) => child.on('close', done))).toBe(0);
  return out;
}

async function pullWith(...files: Pull['files']): Promise<Pull> {
  const pull = await github();
  pull.files = files;
  return pull;
}

const writes = ({ calls }: Pull) => calls.filter((call) => !call.startsWith('GET'));

describe('post-edits places a comment', () => {
  it('on the changed lines, when the file has one changed block', async () => {
    const pull = await pullWith({ filename: 'src/tokens.css', patch: ONE_BLOCK });
    await post(pull, [edit('src/tokens.css', 'reaches Button')]);

    expect(pull.review).toMatchObject([
      { path: 'src/tokens.css', commit_id: 'head', side: 'RIGHT', start_line: 2, start_side: 'RIGHT', line: 3 },
    ]);
    expect(pull.review[0]!.body).toContain('reaches Button');
  });

  it('on the one line that changed, without a range', async () => {
    const pull = await pullWith({ filename: 'a.css', patch: '@@ -7,2 +7,2 @@ .x {\n-  a\n+  b\n }' });
    await post(pull, [edit('a.css', 'x')]);

    expect(pull.review).toMatchObject([{ side: 'RIGHT', line: 7 }]);
    expect(pull.review[0]).not.toHaveProperty('start_line');
  });

  it('on the lines that left, when the edit only removes', async () => {
    const pull = await pullWith({ filename: 'a.css', patch: '@@ -3,4 +3,2 @@\n same\n-  a\n-  b\n same' });
    await post(pull, [edit('a.css', 'x')]);

    expect(pull.review).toMatchObject([{ side: 'LEFT', start_line: 4, start_side: 'LEFT', line: 5 }]);
  });

  it.each([
    ['has more than one changed block', TWO_BLOCKS],
    ['is too large for a diff', undefined],
  ])('on the file, when it %s', async (_, patch) => {
    const pull = await pullWith({ filename: 'a.css', ...(patch === undefined ? {} : { patch }) });
    await post(pull, [edit('a.css', 'x')]);

    expect(pull.review).toMatchObject([{ path: 'a.css', subject_type: 'file' }]);
    expect(pull.review[0]).not.toHaveProperty('line');
  });

  it('nowhere, when the pull request does not change the file, and says so', async () => {
    const pull = await pullWith({ filename: 'b.css', patch: ONE_BLOCK });

    expect(await post(pull, [edit('a.css', 'x')])).toContain('a.css');
    expect(writes(pull)).toEqual([]);
  });

  it('on the next file, when larger ones are not in the pull request', async () => {
    const pull = await pullWith({ filename: 'd.css', patch: ONE_BLOCK });
    await post(pull, ['a.css', 'b.css', 'c.css', 'd.css'].map((path) => edit(path, 'x')));

    expect(pull.review).toMatchObject([{ path: 'd.css' }]);
  });

  it.each([
    ['below it', 'src/a.css', 'apps/shop/src/a.css'],
    ['beside it', '../theme/a.css', 'apps/theme/a.css'],
  ])('on the file GitHub names from the root, when the run was in a folder and the file is %s', async (_, path, filename) => {
    const pull = await pullWith({ filename: 'src/a.css', patch: ONE_BLOCK }, { filename, patch: ONE_BLOCK });
    await post(pull, [edit(path, 'x')], 'head', { from: 'apps/shop' });
    await post(pull, [edit(path, 'y')], 'head', { from: 'apps/shop' });

    expect(pull.review).toMatchObject([{ path: filename, body: edit(path, 'y').body }]);
  });

  it('nowhere, when the pull request is closed', async () => {
    const pull = await pullWith({ filename: 'a.css', patch: ONE_BLOCK });
    pull.state = 'closed';
    await post(pull, [edit('a.css', 'x')]);

    expect(writes(pull)).toEqual([]);
  });

  it('nowhere, and changes nothing, when the branch has left the commit the run read', async () => {
    const pull = await pullWith({ filename: 'a.css', patch: ONE_BLOCK });
    await post(pull, [edit('a.css', 'x')]);
    pull.head = 'next';
    pull.calls = [];
    await post(pull, [], 'head');

    expect(writes(pull)).toEqual([]);
  });

  it('nowhere, when the event names no pull request commit', async () => {
    const pull = await pullWith({ filename: 'a.css', patch: ONE_BLOCK });
    await post(pull, [edit('a.css', 'x')], 'head', { event: { issue: { number: 7 } } });

    expect(pull.calls).toEqual([]);
  });
});

describe('post-edits on a later run', () => {
  const file = { filename: 'a.css', patch: ONE_BLOCK };

  it('rewrites its comment, and writes nothing when nothing changed', async () => {
    const pull = await pullWith(file);
    await post(pull, [edit('a.css', 'two subjects')]);
    await post(pull, [edit('a.css', 'five subjects')]);
    expect(pull.review.map(({ body }) => body)).toEqual([edit('a.css', 'five subjects').body]);

    pull.calls = [];
    await post(pull, [edit('a.css', 'five subjects')]);
    expect(writes(pull)).toEqual([]);
  });

  it('marks a comment whose change is gone, and brings the same one back', async () => {
    const pull = await pullWith(file);
    await post(pull, [edit('a.css', 'x')]);
    await post(pull, []);
    expect(pull.review.map(({ body }) => body)).toEqual([GONE]);

    await post(pull, [edit('a.css', 'x')]);
    expect(pull.review.map(({ body }) => body)).toEqual([edit('a.css', 'x').body]);
  });

  it('never holds more than three, however the files change from run to run, and says which got none', async () => {
    const files = ['a.css', 'b.css', 'c.css', 'd.css', 'e.css'];
    const pull = await pullWith(...files.map((filename) => ({ filename, patch: ONE_BLOCK })));
    await post(pull, [edit('a.css', 'x'), edit('b.css', 'x')]);
    const said = await post(pull, [edit('c.css', 'y'), edit('d.css', 'y'), edit('a.css', 'y')]);

    expect(pull.review.map(({ path, body }) => [path, body])).toEqual([
      ['a.css', edit('a.css', 'y').body],
      ['b.css', GONE],
      ['c.css', edit('c.css', 'y').body],
    ]);
    expect(said).toContain('d.css');

    await post(pull, [edit('e.css', 'z')]);
    expect(pull.review).toHaveLength(3);
  });

  it('keeps what it says of a change still there, when larger ones arrive', async () => {
    const files = ['a.css', 'b.css', 'c.css', 'd.css', 'e.css'];
    const pull = await pullWith(...files.map((filename) => ({ filename, patch: ONE_BLOCK })));
    const said = await post(pull, files.map((path) => edit(path, 'x')));
    expect(pull.review.map(({ path }) => path)).toEqual(['a.css', 'b.css', 'c.css']);
    expect(said).toContain('at most 3 files, so none was added on d.css, e.css');

    await post(pull, [...files].reverse().map((path) => edit(path, 'y')));
    expect(pull.review.map(({ path, body }) => [path, body])).toEqual(
      ['a.css', 'b.css', 'c.css'].map((path) => [path, edit(path, 'y').body]),
    );
  });

  it('leaves another project, a reply and a person alone', async () => {
    const pull = await pullWith(file);
    const at = { path: 'a.css', commit_id: 'head' };
    const others: ReviewComment[] = [
      { id: 1, ...at, body: `${MARKER.replace('storybook-case', 'tribunal')}\nx` },
      { id: 2, ...at, body: `${MARKER}\na reply that starts as ours does`, in_reply_to_id: 9 },
      { id: 3, ...at, body: `> ${MARKER}\n\nIs this right?` },
    ];
    pull.review = structuredClone(others);
    await post(pull, []);

    expect(pull.review).toEqual(others);
  });

  it('finds its comment past the first page', async () => {
    const pull = await pullWith(file);
    pull.review = Array.from({ length: 100 }, (_, id) => ({ id, path: 'a.css', commit_id: 'head', body: 'talk' }));
    await post(pull, [edit('a.css', 'x')]);
    await post(pull, [edit('a.css', 'y')]);

    expect(pull.review).toHaveLength(101);
  });

  it('writes the others when GitHub refuses the edit of one', async () => {
    const pull = await pullWith(file, { filename: 'b.css', patch: ONE_BLOCK });
    await post(pull, [edit('a.css', 'x')]);
    pull.locked = [pull.review[0]!.id];

    expect(await post(pull, [edit('a.css', 'y'), edit('b.css', 'y')])).toContain('the comment on a.css was not written');
    expect(pull.review.map(({ path, body }) => [path, body])).toEqual([
      ['a.css', `${MARKER}\nx`],
      ['b.css', `${MARKER}\ny`],
    ]);
  });

  it('warns and stops when the token may not write', async () => {
    const pull = await pullWith(file);
    pull.readOnly = true;

    expect(await post(pull, [edit('a.css', 'x')])).toContain('::warning::');
    expect(pull.review).toEqual([]);
  });
});
