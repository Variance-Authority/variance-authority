import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAbsentStore, type HistoryStore } from '@variance-authority/history';
import { expect, it, vi } from 'vitest';
import { replaying } from '../../../tools/tla-plan-replaying.js';
import './bin.fixture.js';
import { main } from './bin.js';
import * as resources from './commands/resources.js';
import { collectorOf, configOf, documentFor, runWith, storeAnswering, whiteBaselineOf } from './commands/run-fixture.js';
import { exitFor } from './exit.js';
import cases from './stability-sweep.cases.json' with { type: 'json' };

/**
 * TLA+ contract: tools/tla-test-plans/evidence/StabilitySweep.tla
 * The run's first comparison and its repetition answer separate questions.
 */
const disabledSweeps = cases.filter(({ sweep, limit }) => sweep && limit === 0);

it.each(disabledSweeps)('refuses $name before opening acquisition or history', async (testCase) => {
  const { captures, expected, limit, name, subject } = replaying(testCase);
  const root = await mkdtemp(join(tmpdir(), 'variance-disabled-sweep-'));
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    response.writeHead(500).end();
  });
  const historyFor = vi.spyOn(resources, 'historyFor');
  try {
    const listening = once(server, 'listening');
    server.listen(0, '127.0.0.1');
    await listening;
    const { port } = server.address() as AddressInfo;
    const config = join(root, 'variance.config.json');
    const report = join(root, 'report.json');
    const acquired = join(root, 'collector-opened');
    await writeFile(config, JSON.stringify({
      project: 'disabled-sweep',
      profile: 'chromium',
      viewport: { width: 320, height: 240 },
      retention: 'ephemeral',
      subjects: { kind: 'list', ids: [subject], collector: './collector.mjs' },
      fonts: [],
      alone: { limit },
      history: { endpoint: `http://127.0.0.1:${port}`, token: 'fixture-token' },
      report,
    }));
    await writeFile(join(root, 'collector.mjs'), `
      import { writeFileSync } from 'node:fs';
      export default ({ plan }) => {
        writeFileSync(${JSON.stringify(acquired)}, 'opened');
        return {
          async plan() { return plan; },
          async collect() { throw new Error('collecting a refused subject'); },
          async close() {},
        };
      };
    `);
    let stderr = '';
    const code = await main(['run', '--config', config, '--flakes', '--run', name, '--commit', 'a'.repeat(40)], {
      out: () => undefined,
      err: (line) => { stderr += line; },
    });

    const told = stderr.includes('--flakes needs a second reading, which alone.limit: 0 disables');
    expect({
      captures: existsSync(acquired) ? 1 : 0,
      exit: code,
      stability: told ? 'gap' : 'silent',
      swept: requests.length > 0,
      verdict: existsSync(report) ? 'reported' : 'gap',
    }).toEqual({ captures, ...expected });
    expect(historyFor).not.toHaveBeenCalled();
  } finally {
    historyFor.mockRestore();
    if (server.listening) await new Promise<void>((done) => server.close(() => done()));
    await rm(root, { recursive: true, force: true });
  }
});

it.each(cases.filter((testCase) => !disabledSweeps.includes(testCase)))(
  'reports $name at the scope examined',
  async (testCase) => {
    const { capture, captures, expected, limit, name, repeat, subject, sweep } = replaying(testCase);
    const first = documentFor(subject);
    const different = documentFor(subject, '<div data-va-path="0">different</div>');
    const missing = { ok: false, because: 'the subject did not arrive' } as const;
    const plan = { subjects: [{ subject: { id: subject, kind: 'fixture' as const } }], notObserved: [], warnings: [] };
    let collected = 0;
    const collector = collectorOf(plan, () => {
      const reading = [capture, repeat][collected];
      collected += 1;
      if (reading === 'missing') return missing;
      return { ok: true, document: reading === 'differs' ? different : first };
    });
    const record = vi.fn<HistoryStore['record']>(async () => undefined);
    const history: HistoryStore = {
      ...createAbsentStore(),
      async current() {
        return { observations: [], tokens: [] };
      },
      record,
    };
    const config = configOf({ alone: { limit }, history: { endpoint: 'http://history.internal', token: 'fixture-token' } });

    const { report } = await runWith(config, collector, storeAnswering(whiteBaselineOf(first)), {
      flakes: sweep,
      history,
      identity: { run: name, commit: 'a'.repeat(40) },
    });

    expect(collected).toBe(captures);
    expect(exitFor(report)).toBe(expected.exit);
    expect(record.mock.calls.map(([run, , , instabilities]) => ({
      swept: run.swept,
      unstableSubjects: (instabilities ?? []).map((instability) => instability.subject),
    }))).toEqual([{ swept: expected.swept, unstableSubjects: expected.stability === 'disagreed' ? [subject] : [] }]);
    expect(report.notObserved).toEqual(expected.verdict === 'gap'
      ? [{ subject, kind: 'failed', because: missing.because }]
      : []);
    expect(report.observations.map((observation) => ({
      subject: observation.subject,
      verdict: observation.verdict,
      unstable: observation.unstable !== undefined,
    }))).toEqual(expected.verdict === 'gap'
      ? []
      : [{ subject, verdict: expected.verdict, unstable: expected.stability === 'disagreed' }]);
  },
);
