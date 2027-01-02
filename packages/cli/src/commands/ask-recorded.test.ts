import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packSnapshot } from '@variance-authority/observe';
import { expect, it, onTestFinished } from 'vitest';
import { parseArgs } from '../parse.js';
import { ask, type AskRequest } from './ask.js';
import { IDENTITY, snapshotFor } from './run-fixture.js';
import type { CliRunReport } from './run-report.js';

// The command reads the records a report names beside the report it read.

const REPORT: CliRunReport = {
  runVersion: 1,
  at: '2026-08-01T10:00:00.000Z',
  identity: IDENTITY,
  retention: 'durable',
  observations: [{
    subject: 'clock',
    verdict: 'changed',
    because: 'pixels differ',
    changedPixels: 1,
    regions: [],
    images: { beforeRecord: 'clock.before.json', record: 'clock.after.json' },
  }],
};

it('prints both recorded sides of the element `--element` names', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'variance-ask-recorded-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  for (const [side, at] of [['before', '10:00'], ['after', '10:05']] as const) {
    await writeFile(join(directory, `clock.${side}.json`), JSON.stringify({ snapshot: packSnapshot(snapshotFor('clock', at)) }));
  }

  const command = parseArgs(['ask', 'describe', '--subject', 'clock', '--element', 'span', '--limit', '1']);
  const answer = await ask({ ...(command as unknown as AskRequest), report: join(directory, 'report.json'), read: () => Promise.resolve(REPORT) });

  expect(answer).toContain('text: before "10:00", after "10:05"');
});
