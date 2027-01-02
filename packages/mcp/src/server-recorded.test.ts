import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { CHROMIUM_PROFILE, environmentKey, type SemanticSnapshot } from '@variance-authority/core/format';
import { packSnapshot } from '@variance-authority/observe';
import { afterEach, describe, expect, it } from 'vitest';
import { serveReportFile } from './server.js';

// A report names its records relative to itself, and a connection is given only
// the report's path: the server is what finds the files beside it.

let directory: string | undefined;

afterEach(async () => {
  if (directory !== undefined) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

const snapshot = (color: string): SemanticSnapshot => ({
  formatVersion: 1,
  subject: { id: 'story:pay', kind: 'story' },
  profile: CHROMIUM_PROFILE,
  environment: environmentKey({
    profile: 'chromium',
    engine: 'chromium@131.0.0',
    ruleset: 'r1',
    allowlist: 'a1',
    viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
    fonts: [],
    conditions: {},
    assets: {},
  }),
  renderHash: color,
  structureHash: 's',
  styleHash: color,
  root: { path: '0', tag: 'button', attributes: {}, style: { color }, children: [] },
  styleProvenance: [],
  diagnostics: [],
});

describe('a served report', () => {
  it('answers a recorded element from the files beside it', async () => {
    directory = await mkdtemp(join(tmpdir(), 'variance-server-recorded-'));
    const path = join(directory, 'report.json');
    await writeFile(join(directory, 'pay.before.json'), JSON.stringify({ snapshot: packSnapshot(snapshot('red')) }));
    await writeFile(join(directory, 'pay.after.json'), JSON.stringify({ snapshot: packSnapshot(snapshot('blue')) }));
    await writeFile(path, JSON.stringify({
      runVersion: 1,
      at: '2026-08-06T10:00:00.000Z',
      identity: { renderer: 'playwright-chromium', engine: 'chromium@131.0.0', platform: 'darwin/arm64', deviceScaleFactor: 1, fonts: [] },
      retention: 'durable',
      observations: [{
        subject: 'story:pay', verdict: 'changed', because: 'pixels differ', regions: [],
        images: { beforeRecord: 'pay.before.json', record: 'pay.after.json' },
      }],
      notObserved: [],
    }));

    const input = new PassThrough();
    const output = new PassThrough();
    let said = '';
    output.on('data', (chunk: Buffer) => { said += chunk.toString(); });
    const stop = await serveReportFile(path, { input, output });
    try {
      input.write(`${JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'variance_describe', arguments: { subject: 'story:pay', element: 'button' } },
      })}\n`);
      await expect.poll(() => said, { timeout: 10_000 }).toContain('\n');
      const answer = (JSON.parse(said) as { result: { content: { text: string }[] } }).result.content[0]!.text;
      expect(answer).toContain('style.color: before "red", after "blue"');
    } finally {
      stop();
    }
  });
});
