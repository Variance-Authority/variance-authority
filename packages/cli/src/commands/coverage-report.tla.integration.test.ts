/// <depends path="../../../sense/src/test-selection/vitest.ts" />
import { rm } from 'node:fs/promises';
import { expect, onTestFinished } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import '../bin.fixture.js';
import { main } from '../bin.js';
import cases from './__fixtures__/coverage-report.cases.json' with { type: 'json' };
import type { Covering } from './covering.js';
import { branchCutAway } from './covering-overwritten.fixture.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/CoverageReport.tla */
replays('reports current reach, measured absence and a historical visit in one answer', cases, async () => {
  const root = await branchCutAway();
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const covering = async (format: 'json' | 'text') => {
    let out = '';
    const argv = ['covering', '--file', 'src/a.ts', '--format', format, '--root', root];
    expect(await main(argv, { out: (text) => (out += text), err: () => {} })).toBe(0);
    return out;
  };

  const answer = JSON.parse(await covering('json')) as Covering;
  const text = await covering('text');
  expect(text).toMatch(/line 3\n\s+this range .* which case ran it is not known/u);
  expect(text).toContain('No case called into line 9: unwalked.');
  expect(text).toContain('over another text of src/a.ts');

  // The branch the edit cut, the line past it, and the function no case calls.
  const regions = [3, 5, 9].map((line) => {
    const row = answer.ranges?.find(({ startLine, endLine }) => startLine <= line && line <= endLine);
    if (row === undefined) throw new Error('No coverage range accounts for line ' + line);
    return {
      line,
      current: row.state ?? 'unknown',
      cases: row.tests.map(({ name }) => name),
      historical: (row.overwritten ?? []).map(({ name }) => name),
    };
  });
  return { regions };
}, 120_000);
