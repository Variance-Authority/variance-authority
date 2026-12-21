import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { shardOf } from '@variance-authority/sense/test-selection';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { sharedPlan } from './ci-plan.mjs';

/** `SharedPass.tla`'s cases, asked of the planner, the shard placement and the gate `check.yml` runs. */

interface Case {
  readonly units: number;
  readonly defect: string;
  readonly fate: string;
  readonly passShards: readonly (readonly [number, number])[];
  readonly results: { readonly suite: string; readonly shared: string; readonly record: string };
  readonly mergeable: boolean;
}
interface Job {
  readonly needs?: string | readonly string[];
  readonly steps: readonly { readonly name?: string; readonly run?: string }[];
}

const ROOT = resolve(import.meta.dirname, '..');
const cases = JSON.parse(readFileSync(join(ROOT, 'tools/__fixtures__/shared-pass.cases.json'), 'utf8')) as readonly Case[];
const { jobs } = parse(readFileSync(join(ROOT, '.github/workflows/check.yml'), 'utf8')) as { jobs: Record<string, Job> };
const gate = jobs['check']!.steps.find((step) => step.name === 'combine the harnesses')!.run!;

const needsOf = (job: string): readonly string[] => [jobs[job]!.needs ?? []].flat();

/** What the gate says of `event` when its jobs ended as `ended`, every other job green. */
function verdict(event: string, ended: Readonly<Record<string, string>>, needed = needsOf('check')): { readonly status: number | null; readonly said: string } {
  const needs = Object.fromEntries(needed.map((job) => [job, { result: ended[job] ?? 'success' }]));
  const ran = spawnSync(process.execPath, ['-e', gate], { env: { ...process.env, EVENT: event, RESULTS: JSON.stringify(needs) }, encoding: 'utf8' });
  return { status: ran.status, said: ran.stdout };
}

/** Every job `job` waits for, through the jobs between them. */
function waitsFor(job: string): ReadonlySet<string> {
  const found = new Set<string>();
  const queue = [...needsOf(job)];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    if (found.has(next)) continue;
    found.add(next);
    queue.push(...needsOf(next));
  }
  return found;
}

/** One case for each way the jobs end: the gate reads nothing else, the shard count included. */
const endings = [...new Map(cases.map((each) => [JSON.stringify([each.results, each.mergeable]), each])).values()];

describe('a pull request runs its unit files again on shared modules', () => {
  it.each(endings)('merges only what both runs passed: suite $results.suite, shared-pass $results.shared', ({ results, mergeable }) => {
    const { status, said } = verdict('pull_request', { suite: results.suite, 'shared-pass': results.shared, record: results.record });
    expect(status).toBe(mergeable ? 0 : 1);
    expect(said.includes('::error::not every harness passed')).toBe(!mergeable);
  });

  // A pull request's own jobs are skipped in a merge group, and a merge group's on a push.
  it.each([
    ['merge_group', ['plan', 'queue', 'idea']],
    ['push', ['rules', 'measure', 'base', 'suite', 'record']],
  ])('reads only the jobs %s runs, and each of them', (event, read) => {
    const skipped = Object.fromEntries(needsOf('check').filter((job) => !read.includes(job)).map((job) => [job, 'skipped']));
    expect(verdict(event, skipped).status).toBe(0);
    for (const job of read) expect(verdict(event, { ...skipped, [job]: 'failure' }).said).toContain(`::error::not every harness passed — ${job}: failure`);
  });

  it('refuses a job it reads and does not need', () => {
    const { status, said } = verdict('pull_request', {}, needsOf('check').filter((job) => job !== 'shared-pass'));
    expect(status).toBe(1);
    expect(said).toContain('::error::check reads shared-pass, which it does not need');
  });

  it.each([1, 2, 3, 4])('takes every file once beside %i recorded unit shard(s)', (units) => {
    const legs = Array.from({ length: units }, (_, at) => ({ suite: 'unit', mode: 'selected', shard: `${at + 1}/${units}` }));
    const planned = sharedPlan([...legs, { suite: 'chromium', mode: 'whole', shard: '1/1' }]);
    const { passShards } = cases.find((each) => each.units === units)!;
    expect(planned).toEqual(passShards.map(([part, count]) => ({ mode: 'selected', shard: `${part}/${count}` })));

    const files = ['a', 'b', 'c', 'd'].map((name) => `${name}.test.ts`);
    const times = { recording: 'the record', times: new Map(files.map((file, at) => [file, at + 1])) };
    const taken = planned.flatMap(({ shard }) => {
      const [index, count] = shard.split('/').map(Number) as [number, number];
      return shardOf(files, { index, count }, times).take.map((at) => files[at]!);
    });
    expect([...taken].sort()).toEqual(files);
  });

  it('starts the record without waiting for the pass', () => {
    expect([...waitsFor('record')]).toContain('suite');
    expect([...waitsFor('record')]).not.toContain('shared-pass');
    expect(jobs['suite']!.steps.some((step) => step.run?.includes('test:shared'))).toBe(false);
    expect(jobs['shared-pass']!.steps.some((step) => step.run?.includes('test:shared'))).toBe(true);
  });
});
