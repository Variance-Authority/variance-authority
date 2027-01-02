/// <depends path="./bin.ts" />
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { packSnapshot } from '@variance-authority/observe';
import { writeRunReport } from '@variance-authority/report/file';
import { snapshotFor } from './commands/run-fixture.js';
import { BIN, REPORT, ask, session, writeConfig, type Answer } from './serve.fixture.js';

/**
 * One connection answers about the run and about the code.
 *
 * The two tool sets are mounted in `commands/serve.ts` over one composite
 * subject, and only the tests that spawn it run that file: the tools are tested
 * where they are written, and the wiring that puts both on one server is
 * exactly what a unit test of either half cannot see. An agent that asked
 * `docs_search` here and was told no such tool exists would have to be
 * configured with a second server, which is the arrangement this mount
 * removed — so the assertion is that both names come back from one
 * `tools/list`, and that a source question is actually answered over it.
 *
 * Spawned rather than called, because `serve` speaks on `process.stdin` and
 * `process.stdout` and the transport is half of what is being checked.
 */

let workspace: string;

beforeAll(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'variance-serve-mount-'));
  // The index is made from git's listing, so the workspace is a checkout.
  execFileSync('git', ['init', '--quiet'], { cwd: workspace });
  await mkdir(join(workspace, 'src'), { recursive: true });
  await writeFile(
    join(workspace, 'package.json'),
    JSON.stringify({ name: 'mounted', version: '0.0.0', type: 'module', exports: { '.': './src/index.ts' } }),
  );
  await writeFile(join(workspace, 'src/index.ts'), 'export const mounted = 1;\n');
  await writeRunReport(join(workspace, 'report.json'), REPORT);
  await writeConfig(workspace);
});

afterAll(async () => {
  await rm(workspace, { recursive: true, force: true });
});

describe('the server `variance serve` starts', () => {
  it('lists the run tools and the source tools together', async () => {
    const names = await ask<{ readonly tools: readonly { readonly name: string }[] }>('tools/list', undefined, workspace).then(
      (result) => result.tools.map((tool) => tool.name),
    );
    expect(names).toContain('variance_summary');
    expect(names).toContain('docs_search');
    expect(names).toContain('docs_packages');
    expect(names).toContain('variance_costs');
    expect(names).toContain('variance_decisions');
  });

  it('prints what both sides recorded of an element, from the files beside the report', async () => {
    const beside = await mkdtemp(join(tmpdir(), 'variance-serve-recorded-'));
    try {
      for (const [side, at] of [['before', '10:00'], ['after', '10:05']] as const) {
        await writeFile(join(beside, `clock.${side}.json`), JSON.stringify({ snapshot: packSnapshot(snapshotFor('clock', at)) }));
      }
      await writeRunReport(join(beside, 'report.json'), {
        ...REPORT,
        observations: [{
          subject: 'clock',
          verdict: 'changed',
          because: 'pixels differ',
          changedPixels: 1,
          regions: [],
          images: { beforeRecord: 'clock.before.json', record: 'clock.after.json' },
        }],
      });
      await writeConfig(beside);
      const result = await ask<Answer>('tools/call', { name: 'variance_describe', arguments: { subject: 'clock', element: 'span' } }, beside);
      expect(result.content[0]!.text).toContain('text: before "10:00", after "10:05"');
    } finally {
      await rm(beside, { recursive: true, force: true });
    }
  });

  it('answers a source question from the checkout it was started in', async () => {
    const result = await ask<Answer>('tools/call', { name: 'docs_packages' }, workspace);
    expect(result.content[0]!.text).toContain('mounted');
  });

  it('answers a name written since the generation it holds from that generation, saying it may miss later changes', async () => {
    // The generation is reused for an hour, and a miss reads nothing more:
    // keeping it fresh is `variance index`'s job, so the answer says it is old.
    const server = session(workspace);
    try {
      expect((await server.request<Answer>('tools/call', { name: 'docs_packages' })).isError).toBeUndefined();
      await writeFile(join(workspace, 'src/kept.ts'), 'export function keptOf(amount: number): number {\n  return amount;\n}\n');
      const result = await server.request<Answer>('tools/call', { name: 'docs_symbol', arguments: { name: 'keptOf' } });
      expect(result.isError).toBeUndefined();
      expect(result.content[0]!.text).toContain('`keptOf` is not');
      expect(result.content[0]!.text).not.toContain('src/kept.ts');
      expect(result.content[0]!.text).toMatch(/^Snapshot \S+ may miss later changes: run `variance index`\.$/mu);
    } finally {
      server.close();
      await rm(join(workspace, 'src/kept.ts'), { force: true });
    }
  });

  it('answers from the generation `variance index` published since the one it holds, on the same connection', async () => {
    const server = session(workspace);
    try {
      expect((await server.request<Answer>('tools/call', { name: 'docs_packages' })).isError).toBeUndefined();
      await writeFile(join(workspace, 'src/kept.ts'), 'export function keptOf(amount: number): number {\n  return amount;\n}\n');
      const missed = await server.request<Answer>('tools/call', { name: 'docs_symbol', arguments: { name: 'keptOf' } });
      expect(missed.content[0]!.text).toContain('`keptOf` is not');
      indexed();
      const result = await server.request<Answer>('tools/call', { name: 'docs_symbol', arguments: { name: 'keptOf' } });
      expect(result.isError).toBeUndefined();
      expect(result.content[0]!.text).toContain('src/kept.ts');
    } finally {
      server.close();
      await rm(join(workspace, 'src/kept.ts'), { force: true });
    }
  });

  it('reads the checkout again before `docs_search` lists a name renamed since the generation it holds', async () => {
    await writeFile(join(workspace, 'src/renamed.ts'), 'export function oldName(): number {\n  return 1;\n}\n');
    indexed();
    const server = session(workspace);
    try {
      const before = await server.request<Answer>('tools/call', { name: 'docs_search', arguments: { query: 'oldName' } });
      expect(before.content[0]!.text).toContain('src/renamed.ts');
      await writeFile(join(workspace, 'src/renamed.ts'), 'export function newName(): number {\n  return 1;\n}\n');
      const result = await server.request<Answer>('tools/call', { name: 'docs_search', arguments: { query: 'oldName' } });
      expect(result.isError).toBeUndefined();
      expect(result.content[0]!.text).not.toContain('src/renamed.ts');
      expect(snapshotOf(result.content[0]!.text)).not.toBe(snapshotOf(before.content[0]!.text));
    } finally {
      server.close();
      await rm(join(workspace, 'src/renamed.ts'), { force: true });
    }
  });

  it('reads the checkout again before `docs_search` calls a name published that its barrel stopped passing on', async () => {
    const entry = await readFile(join(workspace, 'src/index.ts'), 'utf8');
    await writeFile(join(workspace, 'src/mid.ts'), "export { passedOn } from './passed.js';\n");
    await writeFile(join(workspace, 'src/passed.ts'), 'export const passedOn = 1;\n');
    await writeFile(join(workspace, 'src/index.ts'), `${entry}export * from './mid.js';\n`);
    indexed();
    const server = session(workspace);
    try {
      const before = await server.request<Answer>('tools/call', { name: 'docs_search', arguments: { query: 'passedOn' } });
      expect(before.content[0]!.text).toContain('mounted · passedOn [const]');
      await writeFile(join(workspace, 'src/mid.ts'), 'export const stayed = 1;\n');
      const result = await server.request<Answer>('tools/call', { name: 'docs_search', arguments: { query: 'passedOn' } });
      expect(result.isError).toBeUndefined();
      expect(result.content[0]!.text).not.toContain('mounted · passedOn [const]');
      expect(snapshotOf(result.content[0]!.text)).not.toBe(snapshotOf(before.content[0]!.text));
    } finally {
      server.close();
      await writeFile(join(workspace, 'src/index.ts'), entry);
      await rm(join(workspace, 'src/mid.ts'), { force: true });
      await rm(join(workspace, 'src/passed.ts'), { force: true });
    }
  });

  it('reads the checkout again before `docs_symbol` answers a name renamed since the generation it holds', async () => {
    await writeFile(join(workspace, 'src/renamed.ts'), 'export function oldName(): number {\n  return 1;\n}\n');
    indexed();
    const server = session(workspace);
    try {
      expect((await server.request<Answer>('tools/call', { name: 'docs_symbol', arguments: { name: 'oldName' } })).content[0]!.text).toContain('src/renamed.ts');
      await writeFile(join(workspace, 'src/renamed.ts'), 'export function newName(): number {\n  return 1;\n}\n');
      const result = await server.request<Answer>('tools/call', { name: 'docs_symbol', arguments: { name: 'oldName' } });
      expect(result.content[0]!.text).toContain('`oldName` is not');
      expect(result.content[0]!.text).not.toContain('src/renamed.ts:1');
    } finally {
      server.close();
      await rm(join(workspace, 'src/renamed.ts'), { force: true });
    }
  });

  it('dates a found answer once, saying why, when the checkout could not be read again', async () => {
    const manifest = await readFile(join(workspace, 'package.json'), 'utf8');
    const source = await readFile(join(workspace, 'src/index.ts'), 'utf8');
    const server = session(workspace);
    try {
      expect((await server.request<Answer>('tools/call', { name: 'docs_symbol', arguments: { name: 'mounted' } })).isError).toBeUndefined();
      await writeFile(join(workspace, 'src/index.ts'), `// moved\n${source}`);
      await writeFile(join(workspace, 'package.json'), '{ half-written');
      const text = (await server.request<Answer>('tools/call', { name: 'docs_symbol', arguments: { name: 'mounted' } })).content[0]!.text;
      expect(text.match(/^Snapshot /gmu)).toHaveLength(1);
      expect(text).toMatch(/^Snapshot \S+ may miss later changes \(the checkout could not be read again: /mu);
    } finally {
      server.close();
      await writeFile(join(workspace, 'package.json'), manifest);
      await writeFile(join(workspace, 'src/index.ts'), source);
    }
  });

  it('keeps the generation it holds while `docs_search` names no file that changed', async () => {
    const server = session(workspace);
    try {
      const before = await server.request<Answer>('tools/call', { name: 'docs_search', arguments: { query: 'mounted' } });
      await writeFile(join(workspace, 'src/kept.ts'), 'export const kept = 1;\n');
      const after = await server.request<Answer>('tools/call', { name: 'docs_search', arguments: { query: 'mounted' } });
      expect(after.content[0]!.text).toBe(before.content[0]!.text);
    } finally {
      server.close();
      await rm(join(workspace, 'src/kept.ts'), { force: true });
    }
  });
});

describe('what review settled, over `variance serve`', () => {
  it('is read from the review deployment with the share token, and a refusal does not close the connection', async () => {
    const asked: { method: string; url: string; authorization: string | undefined }[] = [];
    let refuse = false;
    const deployment = createServer((request, response) => {
      asked.push({ method: request.method ?? '', url: request.url ?? '', authorization: request.headers.authorization });
      response.setHeader('content-type', 'application/json');
      if (refuse) {
        response.statusCode = 403;
        response.end(JSON.stringify({ error: 'that token does not read here' }));
        return;
      }
      response.end(JSON.stringify(
        request.url?.startsWith('/review/concerns?') === true
          ? {
            concerns: [{
              id: 3, build: 'ci-1', subject: 'story:a', title: 'The border is clipped', evidence: [], by: 'anton',
              at: '2026-06-01T10:00:00.000Z', state: 'open', events: [{ state: 'open', by: 'anton', at: '2026-06-01T10:00:00.000Z' }],
            }],
          }
          : { decisions: [{ build: 'ci-1', subject: 'story:a', decision: 'approved', by: 'marina', at: '2026-06-02T10:00:00.000Z' }] },
      ));
    });
    await new Promise<void>((listening) => deployment.listen(0, '127.0.0.1', listening));
    const endpoint = `http://127.0.0.1:${String((deployment.address() as AddressInfo).port)}`;
    const checkout = await mkdtemp(join(tmpdir(), 'variance-serve-decisions-'));
    await writeRunReport(join(checkout, 'report.json'), REPORT);
    await writeConfig(checkout, {
      review: { endpoint, token: { env: 'VARIANCE_REVIEW_INGEST_TOKEN' } },
      share: { kind: 'http', endpoint: `${endpoint}/share`, token: { env: 'VARIANCE_SHARE_TOKEN' } },
    });
    const server = session(checkout, { VARIANCE_SHARE_TOKEN: 'share-secret', VARIANCE_REVIEW_INGEST_TOKEN: 'ingest-secret' });
    try {
      const answer = await server.request<Answer>('tools/call', { name: 'variance_decisions', arguments: { subject: 'story:a' } });
      expect(answer.content[0]!.text).toContain('2026-06-02T10:00:00.000Z  approved  story:a  ci-1  marina');
      const flagged = await server.request<Answer>('tools/call', { name: 'variance_concerns', arguments: { subject: 'story:a' } });
      expect(flagged.content[0]!.text).toContain('  #3  open  story:a  ci-1  "The border is clipped"');
      expect(asked).toEqual([
        { method: 'GET', url: '/review/decisions?subject=story%3Aa&limit=20', authorization: 'Bearer share-secret' },
        { method: 'GET', url: '/review/concerns?subject=story%3Aa', authorization: 'Bearer share-secret' },
      ]);

      refuse = true;
      const refused = await server.request<Answer & { readonly isError?: boolean }>('tools/call', {
        name: 'variance_decisions',
        arguments: { subject: 'story:a' },
      });
      expect(refused.isError).toBe(true);
      expect(refused.content[0]!.text).toMatch(/answered 403: that token does not read here/);
      const after = await server.request<Answer>('tools/call', { name: 'variance_summary' });
      expect(after.content[0]!.text).not.toBe('');
    } finally {
      server.close();
      await new Promise((done) => deployment.close(done));
      await rm(checkout, { recursive: true, force: true });
    }
  });
});

/** The time an answer's generation was made, from its date line. */
function snapshotOf(text: string): string | undefined {
  return /^Snapshot (\S+?)\.$/mu.exec(text)?.[1];
}

/** `variance index`, so that the generation a server reads from holds what the checkout holds now. */
function indexed(cwd = workspace): void {
  execFileSync(process.execPath, [BIN, 'index', '--wait'], { cwd, env: { ...process.env, NO_COLOR: '1', VARIANCE_AUTHORITY_CACHE: join(cwd, 'cache') }, stdio: 'ignore' });
}

