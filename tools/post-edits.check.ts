import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BASE, closeGithubs, github, type Pull, type ReviewComment } from './github-comments.fake.ts';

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

const made: string[] = [];

afterEach(async () => {
  await closeGithubs();
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** The lines of its file a comment belongs on, as the CLI writes them. */
interface On {
  readonly side: 'old' | 'new';
  readonly start: number;
  readonly end: number;
}

const edit = (path: string, text: string, on?: On) => ({ path, body: `${MARKER}\n${text}`, ...(on === undefined ? {} : { on }) });

interface Run {
  readonly event?: object;
  /** `true` where the workflow set `comment-on-edits: 'true'`. */
  readonly asked?: string;
}

/** One run at `ran`, the commit the event named. Resolves to what it printed. */
async function post(pull: Pull, comments: readonly ReturnType<typeof edit>[], ran = 'head', { event, asked = '' }: Run = {}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'va-post-edits-'));
  made.push(dir);
  await writeFile(join(dir, 'edits.json'), JSON.stringify({ marker: MARKER, comments, gone: GONE, most: 3 }), 'utf8');
  await writeFile(join(dir, 'event.json'), JSON.stringify(event ?? { pull_request: { number: 7, head: { sha: ran }, base: { ref: BASE } } }), 'utf8');
  const child = spawn('node', [POSTER, join(dir, 'edits.json')], {
    env: {
      PATH: process.env['PATH'],
      GITHUB_API_URL: pull.url,
      GITHUB_GRAPHQL_URL: `${pull.url}/graphql`,
      GITHUB_EVENT_PATH: join(dir, 'event.json'),
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 'token',
      VARIANCE_EDITS_ASKED: asked,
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

/** A pull request that changes `files`. GitHub refuses a comment on any other. */
async function pullWith(...files: readonly string[]): Promise<Pull> {
  const pull = await github();
  pull.files = files.map((filename) => ({ filename }));
  return pull;
}

/** What the run changed on GitHub. A GraphQL query is a read, though it is sent as a POST. */
const writes = ({ calls }: Pull) => calls.filter((call) => !call.startsWith('GET') && call !== 'POST /graphql');

describe('post-edits places a comment', () => {
  it.each<[string, On | undefined, Partial<ReviewComment>]>([
    ['lines the edit wrote', { side: 'new', start: 2, end: 3 }, { side: 'RIGHT', start_line: 2, start_side: 'RIGHT', line: 3 }],
    ['one line, without a range', { side: 'new', start: 7, end: 7 }, { side: 'RIGHT', line: 7 }],
    ['lines that left', { side: 'old', start: 4, end: 5 }, { side: 'LEFT', start_line: 4, start_side: 'LEFT', line: 5 }],
    ['file, when it is given no lines', undefined, { subject_type: 'file' }],
  ])('on the %s', async (_, on, where) => {
    const pull = await pullWith('a.css');
    await post(pull, [edit('a.css', 'x', on)]);

    expect(pull.review).toEqual([{ id: 100, path: 'a.css', commit_id: 'head', body: edit('a.css', 'x').body, ...where }]);
  });

  it('on the next file, when GitHub refuses it on larger ones, and says which', async () => {
    const pull = await pullWith('d.css');
    const said = await post(pull, ['a.css', 'b.css', 'c.css', 'd.css'].map((path) => edit(path, 'x')));

    expect(pull.review).toMatchObject([{ path: 'd.css' }]);
    expect(said).toContain('the comment on a.css was not written');
  });

  it('nowhere, when the pull request is closed', async () => {
    const pull = await pullWith('a.css');
    pull.state = 'closed';
    await post(pull, [edit('a.css', 'x')]);

    expect(writes(pull)).toEqual([]);
  });

  it('nowhere, and changes nothing, when the branch has left the commit the run read', async () => {
    const pull = await pullWith('a.css');
    await post(pull, [edit('a.css', 'x')]);
    pull.head = 'next';
    pull.calls = [];
    await post(pull, [], 'head');

    expect(writes(pull)).toEqual([]);
  });

  it('nowhere, when the event names no pull request commit', async () => {
    const pull = await pullWith('a.css');
    await post(pull, [edit('a.css', 'x')], 'head', { event: { issue: { number: 7 } } });

    expect(pull.calls).toEqual([]);
  });
});

describe('post-edits on a later run', () => {
  const file = 'a.css';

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
    const pull = await pullWith(...files);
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
    const pull = await pullWith(...files);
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
    const pull = await pullWith(file, 'b.css');
    await post(pull, [edit('a.css', 'x')]);
    pull.locked = [pull.review[0]!.id];

    expect(await post(pull, [edit('a.css', 'y'), edit('b.css', 'y')])).toContain('the comment on a.css was not written');
    expect(pull.review.map(({ path, body }) => [path, body])).toEqual([
      ['a.css', `${MARKER}\nx`],
      ['b.css', `${MARKER}\ny`],
    ]);
  });

  it('stops when the token may not write, and warns a workflow that asked', async () => {
    const pull = await pullWith(file);
    pull.readOnly = true;

    expect(await post(pull, [edit('a.css', 'x')], 'head', { asked: 'true' })).toContain('::warning::');
    expect(await post(pull, [edit('a.css', 'x')])).not.toContain('::warning::');
    expect(pull.review).toEqual([]);
  });

  it('asks once, however many files there are, when the token may not write', async () => {
    const pull = await pullWith(file, 'b.css');
    pull.readOnly = true;
    await post(pull, [edit('a.css', 'x'), edit('b.css', 'x')]);

    expect(pull.calls.filter((call) => call.startsWith('POST') && call.includes('/comments'))).toHaveLength(1);
  });

  it('leaves an earlier comment when the token may no longer write, and warns a workflow that asked', async () => {
    const pull = await pullWith(file);
    await post(pull, [edit('a.css', 'x')]);
    pull.readOnly = true;

    expect(await post(pull, [edit('a.css', 'y')], 'head', { asked: 'true' })).toContain('::warning::');
    const said = await post(pull, [edit('a.css', 'y')]);
    expect(said).toContain('the comment on a.css was not written');
    expect(said).not.toContain('::warning::');
    expect(pull.review.map(({ body }) => body)).toEqual([edit('a.css', 'x').body]);
  });
});
