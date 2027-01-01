import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { commentMarker } from '@variance-authority/cli';
import { afterEach, describe, expect, it } from 'vitest';
import { closeGithubs, github, type Pull } from './github-comments.fake.ts';

/**
 * The action's poster keeps one comment per project on a pull request.
 *
 * A repository that runs two gates, one config each, runs this twice on the
 * same pull request. Each run carries its own project's marker, so each finds
 * the comment it wrote and leaves the other's alone. A comment written before
 * the marker carried a project is still on open pull requests: with
 * `--adopt-unkeyed true` the poster takes the comment over instead of posting a
 * second one beside it, unless the run says it never wrote one.
 *
 * Driven as the action runs it, a process against a GitHub API, here a local
 * one that keeps the pull request's comments in memory.
 */

const ROOT = resolve(import.meta.dirname, '..');
const POSTER = join(ROOT, '.github/actions/variance/post-comment.mjs');
const OLD = '<!-- variance-authority: pr-docket v1 -->';
const TRIBUNAL = commentMarker('tribunal');
const STORYBOOK = commentMarker('storybook-case');

const made: string[] = [];

afterEach(async () => {
  await closeGithubs();
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function clearedFile(text: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'va-post-comment-cleared-'));
  made.push(dir);
  const file = join(dir, 'cleared.md');
  await writeFile(file, text, 'utf8');
  return file;
}

async function poster(pull: Pull, body: string, args: readonly string[]): Promise<{ code: number | null; out: string; output: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'va-post-comment-'));
  made.push(dir);
  const file = join(dir, 'comment.md');
  await writeFile(file, body, 'utf8');
  const outputs = join(dir, 'outputs');
  await writeFile(outputs, '', 'utf8');
  const child = spawn('node', [POSTER, '--body-file', file, '--pr', '7', ...args], {
    cwd: ROOT,
    env: { PATH: process.env['PATH'], GITHUB_API_URL: pull.url, GITHUB_OUTPUT: outputs, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 'token' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (chunk: Buffer) => {
    out += chunk.toString('utf8');
  });
  child.stderr.on('data', (chunk: Buffer) => {
    out += chunk.toString('utf8');
  });
  const code = await new Promise<number | null>((done) => child.on('close', done));
  return { code, out, output: await readFile(outputs, 'utf8') };
}

const docket = (marker: string, text: string) => `${marker}\n\n## Visual variance in project \`case\` — ${text}\n`;

describe('post-comment', () => {
  it("keeps one comment for each project, and a rerun rewrites only its own project's", async () => {
    const pull = await github([{ id: 1, body: 'a reviewer said something' }]);

    await poster(pull, docket(TRIBUNAL, 'tribunal first'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);
    await poster(pull, docket(STORYBOOK, 'storybook first'), ['--marker', STORYBOOK, '--adopt-unkeyed', 'false']);
    const rerun = await poster(pull, docket(TRIBUNAL, 'tribunal again'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);

    expect(rerun.code).toBe(0);
    expect(pull.comments.map((comment) => comment.body)).toEqual([
      'a reviewer said something',
      docket(TRIBUNAL, 'tribunal again'),
      docket(STORYBOOK, 'storybook first'),
    ]);
  });

  it('keeps one review on the pull request, rewritten beside the docket and never adopting it', async () => {
    const REVIEW = '<!-- variance-authority: review -->';
    const review = (text: string) => `${REVIEW}\n\n${text}\n`;
    const pull = await github([{ id: 1, body: docket(OLD, 'the gate from before the upgrade') }, { id: 2, body: docket(TRIBUNAL, 'the gate') }]);

    await poster(pull, review('first push'), ['--marker', REVIEW, '--adopt-unkeyed', 'false']);
    await poster(pull, review('second push'), ['--marker', REVIEW, '--adopt-unkeyed', 'false']);

    expect(pull.comments.map((comment) => comment.body)).toEqual([
      docket(OLD, 'the gate from before the upgrade'),
      docket(TRIBUNAL, 'the gate'),
      review('second push'),
    ]);
  });

  it.each([['its own marker', TRIBUNAL], ['the marker it may adopt', OLD]])("leaves a person's quote of %s alone, and posts beside it", async (_, marker) => {
    const quote = { id: 1, body: `> ${marker}\n\nIs this right?` };
    const pull = await github([{ ...quote }]);

    await poster(pull, docket(TRIBUNAL, 'first'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'true']);

    expect(pull.comments).toHaveLength(2);
    expect(pull.comments[0]).toEqual(quote);
  });

  it('says what the comment held is still in the run when the token cannot write', async () => {
    const pull = await github();
    pull.readOnly = true;

    const refused = await poster(pull, docket(TRIBUNAL, 'a review'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);

    expect(refused.code).toBe(0);
    expect(refused.out).toContain('what the comment would have said is still in the run.');
  });

  it('takes over the comment written under the adopted marker rather than posting beside it', async () => {
    const pull = await github([{ id: 1, body: docket(OLD, 'from before the upgrade') }]);

    const { code } = await poster(pull, docket(STORYBOOK, 'after the upgrade'), [
      '--marker',
      STORYBOOK,
      '--adopt-unkeyed',
      'true',
    ]);

    expect(code).toBe(0);
    expect(pull.comments).toEqual([{ id: 1, body: docket(STORYBOOK, 'after the upgrade') }]);
    expect(pull.calls.filter((call) => call.startsWith('POST'))).toEqual([]);
  });

  it("clears an adopted comment under the project's own marker when the run is clean", async () => {
    const pull = await github([{ id: 1, body: docket(OLD, 'from before the upgrade') }]);

    await poster(pull, '', ['--marker', STORYBOOK, '--adopt-unkeyed', 'true', '--cleared-file', await clearedFile(`${STORYBOOK}\ncleared`)]);

    expect(pull.comments).toHaveLength(1);
    expect(pull.comments[0]?.body.startsWith(`${STORYBOOK}\n`)).toBe(true);
    expect(pull.comments[0]?.body).not.toContain(OLD);
  });

  it("prefers its own project's comment to one it could adopt", async () => {
    const pull = await github([
      { id: 1, body: docket(OLD, 'from before the upgrade') },
      { id: 2, body: docket(STORYBOOK, 'already upgraded') },
    ]);

    await poster(pull, docket(STORYBOOK, 'rerun'), ['--marker', STORYBOOK, '--adopt-unkeyed', 'true']);

    expect(pull.comments).toEqual([
      { id: 1, body: docket(OLD, 'from before the upgrade') },
      { id: 2, body: docket(STORYBOOK, 'rerun') },
    ]);
  });

  it("leaves the unkeyed comment to the gate that wrote it when this one never did", async () => {
    // Only the gate that commented before the upgrade wrote the unkeyed docket;
    // a gate that comments for the first time and took it would replace that
    // gate's docket, or clear it on a clean run.
    const pull = await github([{ id: 1, body: docket(OLD, 'storybook, before the upgrade') }]);

    await poster(pull, '', ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);
    await poster(pull, docket(TRIBUNAL, 'tribunal'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);

    expect(pull.comments).toEqual([
      { id: 1, body: docket(OLD, 'storybook, before the upgrade') },
      { id: 100, body: docket(TRIBUNAL, 'tribunal') },
    ]);
  });

  it('takes its own comment on a later page over an unkeyed one on an earlier page', async () => {
    const chatter = Array.from({ length: 150 }, (_, index) => ({ id: index + 2, body: `comment ${index}` }));
    const pull = await github([{ id: 1, body: docket(OLD, 'from before the upgrade') }, ...chatter, { id: 999, body: docket(STORYBOOK, 'mine') }]);

    await poster(pull, docket(STORYBOOK, 'rerun'), ['--marker', STORYBOOK, '--adopt-unkeyed', 'true']);

    expect(pull.comments[0]).toEqual({ id: 1, body: docket(OLD, 'from before the upgrade') });
    expect(pull.comments.at(-1)).toEqual({ id: 999, body: docket(STORYBOOK, 'rerun') });
    expect(pull.calls.filter((call) => call.startsWith('GET'))).toHaveLength(2);
  });

  it('hands the check the address of the comment it wrote, new or updated', async () => {
    const pull = await github([{ id: 1, body: docket(TRIBUNAL, 'the last run') }]);

    const updated = await poster(pull, docket(TRIBUNAL, 'rerun'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);
    const created = await poster(pull, docket(STORYBOOK, 'first'), ['--marker', STORYBOOK, '--adopt-unkeyed', 'false']);

    expect(updated.output).toBe('comment-url=https://github.test/o/r/pull/7#issuecomment-1\n');
    expect(created.output).toBe('comment-url=https://github.test/o/r/pull/7#issuecomment-100\n');
  });

  it('hands over no address when GitHub refused the comment, because there is none to go to', async () => {
    const pull = await github();
    pull.readOnly = true;

    const { code, output } = await poster(pull, docket(TRIBUNAL, 'a fork'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);

    expect(code).toBe(0);
    expect(output).toBe('');
  });

  it('writes the cleared comment it is given, and links nothing: a clean run has no error to carry it', async () => {
    const pull = await github([{ id: 1, body: docket(TRIBUNAL, 'the last run') }]);

    const { output } = await poster(pull, '', ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false', '--cleared-file', await clearedFile('the rendered text')]);

    expect(pull.comments[0]?.body).toBe('the rendered text');
    expect(output).toBe('');
  });

  it('refuses to clear a docket with no cleared comment, and leaves it standing', async () => {
    const pull = await github([{ id: 1, body: docket(TRIBUNAL, 'the last run') }]);

    const { code, out } = await poster(pull, '', ['--marker', TRIBUNAL, '--adopt-unkeyed', 'false']);

    expect(code).toBe(2);
    expect(out).toContain('--cleared-file');
    expect(pull.comments[0]?.body).toBe(docket(TRIBUNAL, 'the last run'));
  });

  it('refuses to guess whether to adopt', async () => {
    const pull = await github();

    const { code, out } = await poster(pull, docket(TRIBUNAL, 'tribunal'), ['--marker', TRIBUNAL, '--adopt-unkeyed', 'yes']);

    expect(code).not.toBe(0);
    expect(out).toContain('--adopt-unkeyed');
    expect(pull.calls).toEqual([]);
  });

  it('is told whether to adopt by every workflow and action that runs it', async () => {
    // The poster refuses to run without the answer, so a caller that leaves it
    // out fails only on a pull request, on the step that was to tell the
    // reviewer. Read as text: a command is the lines a trailing `\` joins.
    const places = [
      ...(await readdir(join(ROOT, '.github/workflows'))).filter((name) => name.endsWith('.yml')).map((name) => `.github/workflows/${name}`),
      '.github/actions/variance/action.yml',
      '.github/actions/variance/review/action.yml',
    ];
    const commands: string[] = [];
    for (const place of places) {
      const lines = (await readFile(join(ROOT, place), 'utf8')).split('\n');
      for (const [index, line] of lines.entries()) {
        if (!line.includes('post-comment.mjs') || line.trimStart().startsWith('#')) continue;
        let command = line;
        for (let next = index; lines[next]?.trimEnd().endsWith('\\'); next += 1) command += `\n${lines[next + 1]}`;
        commands.push(`${place}: ${command.trim()}`);
      }
    }

    expect(commands.length).toBeGreaterThanOrEqual(2);
    expect(commands.filter((command) => !/--adopt-unkeyed (true|false|"\$[A-Z_]+")/u.test(command))).toEqual([]);
  });
});
