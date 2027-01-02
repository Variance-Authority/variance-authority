import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { packSnapshot } from '@variance-authority/observe';
import { expect, it, onTestFinished } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { IDENTITY, snapshotFor } from './run-fixture.js';
import type { CliRunReport } from './run-report.js';

// The command reads the records a report names beside the report that named them.

const reportOf = (subject: string): CliRunReport => ({
  runVersion: 1,
  at: '2026-08-01T10:00:00.000Z',
  identity: IDENTITY,
  retention: 'durable',
  observations: [{
    subject,
    verdict: 'changed',
    because: 'pixels differ',
    changedPixels: 1,
    regions: [],
    images: { beforeRecord: 'a.before.json', record: 'a.after.json' },
  }],
});

/** A run in its own directory: its report, and the two records beside it. */
async function runIn(directory: string, subject: string, before: string, after: string): Promise<string> {
  await mkdir(directory, { recursive: true });
  for (const [side, at] of [['before', before], ['after', after]] as const) {
    await writeFile(join(directory, `a.${side}.json`), JSON.stringify({ snapshot: packSnapshot(snapshotFor(subject, at)) }));
  }
  const path = join(directory, 'report.json');
  await writeFile(path, JSON.stringify(reportOf(subject)));
  return path;
}

async function asked(configured: string, subject: string, ...reports: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const config = join(dirname(configured), 'variance.config.json');
  await writeFile(config, JSON.stringify({
    project: 'recorded',
    profile: 'chromium',
    viewport: { width: 1280, height: 800 },
    retention: 'ephemeral',
    subjects: { kind: 'list', ids: ['clock', 'timer'], collector: './collector.mjs' },
    fonts: [],
    report: 'report.json',
  }));
  const code = await main(
    ['ask', 'describe', ...reports, '--config', config, '--subject', subject, '--element', 'span', '--limit', '1'],
    { out: (text) => out.push(text), err: (text) => out.push(text) },
  );
  return { code, out: out.join('') };
}

async function answered(configured: string, subject: string, ...reports: string[]): Promise<string> {
  const { code, out } = await asked(configured, subject, ...reports);
  expect(code, out).toBe(0);
  return out;
}

it('reads the records beside the report that named the subject: the configured one, one named elsewhere, or its own shard', async () => {
  const root = await mkdtemp(join(tmpdir(), 'variance-ask-recorded-'));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  // Every run names its files alike, so a wrong directory answers with another run's rows.
  const configured = await runIn(join(root, 'here'), 'clock', '10:00', '10:05');
  const elsewhere = await runIn(join(root, 'elsewhere'), 'clock', '11:00', '11:05');
  const shard = await runIn(join(root, 'shard'), 'timer', '12:00', '12:05');

  expect(await answered(configured, 'clock')).toContain('text: before "10:00", after "10:05"');
  expect(await answered(configured, 'clock', elsewhere)).toContain('text: before "11:00", after "11:05"');
  expect(await answered(configured, 'clock', elsewhere, shard)).toContain('text: before "11:00", after "11:05"');
  expect(await answered(configured, 'timer', elsewhere, shard)).toContain('text: before "12:00", after "12:05"');
});

it('refuses an element of a subject that did not change as the asker’s mistake, not as a crash', async () => {
  const root = await mkdtemp(join(tmpdir(), 'variance-ask-recorded-'));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'report.json');
  const report = reportOf('clock');
  await writeFile(path, JSON.stringify({
    ...report,
    observations: [{ subject: 'clock', verdict: 'unchanged', because: 'the same document', regions: [] }],
  }));

  const { code, out } = await asked(path, 'clock');
  expect(code).toBe(2);
  expect(out).toMatch(/^`clock` is `unchanged`, and a run leaves the records/u);
  expect(out).not.toContain('a defect in the tool');
});
