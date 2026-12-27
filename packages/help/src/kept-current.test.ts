import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { daemonPlaces, daemonRuns } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keptCurrent } from './kept-current.js';
import { readWorkspace } from './read.js';
import { serveWorkspace } from './server.js';
import { workspaceSnapshotPath } from './snapshot.js';

const MADE = '2026-01-01T00:00:00.000Z';
const LATER = Date.parse('2026-01-02T00:00:00.000Z');

let folder: string;
let index: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'variance-kept-'));
  index = join(folder, 'source-index');
});
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

/** A daemon that lets one question go, by default because it has the index current. */
const asked = async (ask: () => Promise<unknown>, answer: (question: string) => void = (question) => rmSync(question)): Promise<void> => {
  const { questions } = daemonPlaces(index);
  mkdirSync(questions, { recursive: true });
  const daemon = daemonRuns(index);
  const done = ask();
  const waiting = await vi.waitFor(() => { const [name] = readdirSync(questions); expect(name).toBeDefined(); return name!; });
  answer(join(questions, waiting));
  await done;
  daemon.release();
};

it('says no answer is current, and a refusal outdated, where no daemon keeps the index', async () => {
  const kept = keptCurrent(index, true);
  await kept.ask();
  expect(kept.unseen()).toBeUndefined();
  expect(kept.outdated(undefined, MADE, LATER)).toBe(true);
});

it('says an answer is current, and no refusal outdated, once the daemon brought the index up to the question, until it cannot be read again', async () => {
  const kept = keptCurrent(index, true);
  await asked(kept.ask);
  expect(kept.unseen()).toBe(false);
  expect(kept.outdated(undefined, MADE, LATER)).toBe(false);
  kept.unread('unreadable');
  expect(kept.unseen()).toBe('the index could not be read again');
  expect(kept.outdated(undefined, MADE, LATER)).toBe('the index could not be read again');
});

it('leaves a server that compares for itself to say when its reading is older than the question', async () => {
  const kept = keptCurrent(index, false);
  await kept.ask();
  expect(kept.outdated(undefined, MADE, LATER)).toBe(true);
});

/** What a server that holds a published workspace answers, one request at a time. */
const serving = async (work: (request: (method: string, params?: object) => Promise<string>, search: () => Promise<string>) => Promise<void>): Promise<void> => {
  const root = join(folder, 'workspace');
  cpSync(join(import.meta.dirname, '__fixtures__/workspace'), root, { recursive: true });
  for (const args of [['init', '--quiet'], ['add', '.'], ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'fixture']]) execFileSync('git', args, { cwd: root });
  await readWorkspace(root, { index });

  const input = new PassThrough();
  const output = new PassThrough().setEncoding('utf8');
  const stop = serveWorkspace(root, { input, output, index, justAnswer: true });
  const request = async (method: string, params?: object): Promise<string> => {
    const answered = new Promise<string>((resolve) => { output.once('data', resolve); });
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`);
    return answered;
  };
  try {
    await work(request, async () => {
      const { result } = JSON.parse(await request('tools/call', { name: 'docs_search', arguments: { query: 'measure' } })) as { result: { content: [{ text: string }] } };
      return result.content[0].text;
    });
  } finally {
    stop();
  }
};

it('changes the date line of the answer it waited for, and nothing a server lists', () => serving(async (request, search) => {
  const listed = await request('tools/list');
  const uncompared = await search();
  let current = '';
  await asked(async () => { current = await search(); });

  expect(uncompared).toContain('may miss later changes');
  expect(current).not.toContain('may miss later changes');
  expect(current.split('\n').slice(0, -1)).toEqual(uncompared.split('\n').slice(0, -1));
  expect(await request('tools/list')).toBe(listed);
  expect(await search()).toBe(uncompared);
}));

it('does not call the reading it holds current when what the daemon published was deleted before it was read', () => serving(async (_request, search) => {
  await search();
  let answer = '';
  await asked(async () => { answer = await search(); }, (question) => {
    rmSync(workspaceSnapshotPath(index), { recursive: true });
    rmSync(question);
  });
  expect(answer).toMatch(/may miss later changes \(the cache was deleted before it was read\)/u);
}));

it('says in the answer that the daemon could not update the index', () => serving(async (_request, search) => {
  let answer = '';
  await asked(async () => { answer = await search(); }, (question) => writeFileSync(question, 'failed\n'));
  expect(answer).toMatch(/may miss later changes \(`variance daemon` could not update the index, and its output says why\): run/u);
}));
