import { describe, expect, it } from 'vitest';
import { nativeArtifact, runWithScanner } from './native-run.mjs';

const OURS = 7;
const artifact = (minute: number, run: number, over: Record<string, unknown> = {}) => ({
  created_at: `2026-12-21T11:0${minute}:00Z`, expired: false, workflow_run: { id: run, repository_id: OURS, head_repository_id: OURS }, ...over,
});

describe('the run whose native scanner a build takes', () => {
  it('names the artifact by the compiled inputs, in characters an artifact name may hold', () => {
    expect(nativeArtifact('3c67:2df3')).toBe('variance-native-3c67-2df3');
  });
  it('takes the newest upload, not the first one listed', () => {
    expect(runWithScanner([artifact(1, 10), artifact(3, 30), artifact(2, 20)])).toBe(30);
  });
  it('never takes a binary a fork uploaded, nor one whose fork is gone', () => {
    const from = (head: number | null) => ({ workflow_run: { id: 30, repository_id: OURS, head_repository_id: head } });
    expect(runWithScanner([artifact(3, 30, from(8)), artifact(2, 20, from(null)), artifact(1, 10)])).toBe(10);
  });
  it('passes over an expired upload and answers nothing when none is left', () => {
    expect(runWithScanner([artifact(1, 10, { expired: true })])).toBeUndefined();
    expect(runWithScanner([])).toBeUndefined();
  });
});
