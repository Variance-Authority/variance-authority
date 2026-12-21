import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { nativeRun } from './native-run.mjs';

const OURS = 7;
const artifact = (minute: number, run: number, over: Record<string, unknown> = {}) => ({
  created_at: `2026-12-21T11:0${minute}:00Z`, expired: false, workflow_run: { id: run, repository_id: OURS, head_repository_id: OURS }, ...over,
});

const printed = (artifacts: unknown[]) => execFileSync(
  process.execPath, [fileURLToPath(new URL('native-run.mjs', import.meta.url))], { input: JSON.stringify({ artifacts }), encoding: 'utf8' },
);

describe('the run whose native scanner a build takes', () => {
  it('takes the newest upload, not the first one listed', () => {
    expect(nativeRun([artifact(1, 10), artifact(3, 30), artifact(2, 20)])).toBe(30);
  });
  it('never takes a binary a fork uploaded, nor one whose fork is gone', () => {
    const from = (head: number | null) => ({ workflow_run: { id: 30, repository_id: OURS, head_repository_id: head } });
    expect(nativeRun([artifact(3, 30, from(8)), artifact(2, 20, from(null)), artifact(1, 10)])).toBe(10);
  });
  it('passes over an expired upload and answers nothing when none is left', () => {
    expect(nativeRun([artifact(1, 10, { expired: true })])).toBeUndefined();
    expect(nativeRun([])).toBeUndefined();
  });
  it('prints the run for the build, and nothing when there is none', () => {
    expect(printed([artifact(1, 10)])).toBe('10\n');
    expect(printed([])).toBe('');
  });
});
