import { relationsOfFiles } from '@variance-authority/core/relate';
import type { TestCoverage } from '@variance-authority/sense/coverage';
import { describe, expect, it } from 'vitest';
import { driftWords, reviewDrift, type DriftInput, type DriftRecord } from './review-drift.js';

/** `test/a.test.ts` imports `src/a.ts`; `src/lazy.ts` is imported by nothing, so a load of it is drift. */
const RELATIONS = relationsOfFiles([
  { file: 'test/a.test.ts', edges: [{ to: 'src/a.ts', kind: 'imports' as const }] },
  { file: 'src/a.ts' },
  { file: 'src/lazy.ts' },
  { file: 'src/setup-a.ts' },
  { file: 'src/setup-b.ts' },
]);

function record(commit: string, loads: readonly string[], instrumentation = 'probes-1'): DriftRecord {
  const modules = ['src/a.ts', ...loads].map((file) => ({ file, blocks: [{ kind: 'module', testFiles: ['test/a.test.ts'] }] }));
  const coverage = { version: 3, instrumentation, tests: [{ file: 'test/a.test.ts' }], modules } as unknown as TestCoverage;
  return { commit, coverage, observed: new Set(['test/a.test.ts']) };
}

function input(partial: Partial<DriftInput>): DriftInput {
  return {
    relations: RELATIONS,
    sources: new Set(['src/a.ts', 'src/lazy.ts', 'test/a.test.ts']),
    before: [],
    baseBefore: [],
    unrelated: false,
    baseline: record('base', []),
    head: record('head', []),
    base: { added: new Map(), removed: new Map(), created: new Set(), unknown: new Set() },
    changed: [],
    since: [],
    ran: new Set(),
    strayed: [],
    present: () => true,
    ...partial,
  };
}

const LAZY = { file: 'src/lazy.ts', test: 'test/a.test.ts' };

describe('the drift a review reports', () => {
  it('changes no shape when the run drifts where the mainline did', () => {
    const both = record('base', ['src/lazy.ts']);
    expect(reviewDrift(input({ baseline: both, head: { ...both, commit: 'head' } }))).toMatchObject({ baseline: 'base', compared: 1, grown: [], shrunk: [] });
  });

  it('names a row the run grew and one it shrank', () => {
    expect(reviewDrift(input({ head: record('head', ['src/lazy.ts']) }))).toMatchObject({ grown: [LAZY], shrunk: [] });
    expect(reviewDrift(input({ baseline: record('base', ['src/lazy.ts']) }))).toMatchObject({ grown: [], shrunk: [LAZY] });
  });

  it('is not checked for a suite with no walk, a missing record or records cut by different probes', () => {
    expect(reviewDrift(input({ unrelated: true }))).toEqual({ unchecked: expect.stringContaining('relations: false') });
    expect(reviewDrift(input({ baseline: { missing: 'the share has none' } }))).toEqual({ unchecked: 'the share has none' });
    expect(reviewDrift(input({ head: record('head', [], 'probes-2') }))).toEqual({ unchecked: expect.stringContaining('probes-2') });
  });

  it('compares a change that moved what the walk or the run rests on, and names the move as the cause', () => {
    const drift = reviewDrift(input({ moved: 'installed `vitest` differently', head: record('head', ['src/lazy.ts']) }));
    expect(drift).toMatchObject({ baseline: 'base', cause: 'the change installed `vitest` differently', grown: [LAZY] });
    expect(driftWords(drift, (value) => value).sentence).toContain('The change installed `vitest` differently, so the walk itself moved.');
  });

  it('takes a record at an earlier mainline commit when the commits between move nothing the walk reads', () => {
    const earlier = record('earlier', ['src/lazy.ts']);
    expect(reviewDrift(input({ baseline: earlier, between: ['README.md', 'docs/a.md'], distance: 3, head: record('head', ['src/lazy.ts']) }))).toMatchObject({
      baseline: 'earlier',
      grown: [],
    });
  });

  it('names a record at an earlier mainline commit incompatible when the commits between moved the walk', () => {
    const drift = reviewDrift(input({ baseline: record('0123456789abcdef', []), between: ['README.md', 'src/a.ts'], distance: 3 }));
    expect(drift).toEqual({ unchecked: "the mainline's record stands at 0123456789ab, 3 commits before the merge base, and the commits between them moved `src/a.ts`, which the walk reads, so it is not a baseline for this change" });
    expect(reviewDrift(input({ between: ['yarn.lock'], movedBetween: 'installed `vitest` differently' }))).toEqual({ unchecked: expect.stringContaining('the commits between them installed `vitest` differently') });
  });

  it('walks the baseline from the merge base\'s `before`, not the checkout\'s', () => {
    const drift = reviewDrift(input({ before: ['src/setup-b.ts'], baseBefore: ['src/setup-a.ts'], baseline: record('base', ['src/setup-a.ts']), head: record('head', ['src/setup-b.ts']) }));
    expect(drift).toMatchObject({ grown: [], shrunk: [] });
    expect(reviewDrift(input({ baseBefore: { missing: 'the merge base\'s variance.config.json is not JSON' } }))).toEqual({ unchecked: 'the merge base\'s variance.config.json is not JSON' });
  });

  it('is not checked when the change edited what decides where an unchanged import resolves', () => {
    // `src/a.ts` imports `@/service`, unchanged; the change points `paths` from `src/old/` to `src/new/`.
    const relations = relationsOfFiles([
      { file: 'test/a.test.ts', edges: [{ to: 'src/a.ts', kind: 'imports' as const }] },
      { file: 'src/a.ts', edges: [{ to: 'src/new/service.ts', kind: 'imports' as const }] },
      { file: 'src/new/service.ts' },
      { file: 'src/old/service.ts' },
    ]);
    const drift = reviewDrift(input({ relations, changed: ['tsconfig.json'], baseline: record('base', ['src/old/service.ts']), head: record('head', ['src/new/service.ts']) }));
    expect(drift).toEqual({ unchecked: expect.stringContaining('`tsconfig.json`') });
    expect(reviewDrift(input({ changed: ['yarn.lock', 'src/a.ts'] }))).toMatchObject({ compared: 1 });
    // The install diff reads no Bun lockfile, so nothing else names what this one moved.
    expect(reviewDrift(input({ changed: ['app/bun.lock', 'src/a.ts'] }))).toEqual({ unchecked: expect.stringContaining('`app/bun.lock`') });
  });

  it('is not checked when the checkout moved a file the walk reads after its runs, and compared when the runs ran it as it stands', () => {
    // The runs loaded `src/lazy.ts` through an import `src/a.ts` has since dropped.
    const stale = input({ head: record('head', ['src/lazy.ts']), since: ['src/a.ts'], ran: new Set() });
    expect(reviewDrift(stale)).toEqual({ unchecked: expect.stringContaining('`src/a.ts`') });
    expect(reviewDrift({ ...stale, ran: new Set(['src/a.ts']) })).toMatchObject({ grown: [LAZY] });
    expect(reviewDrift(input({ since: { missing: 'git could not say' } }))).toEqual({ unchecked: expect.stringContaining('git could not say') });
  });

  it('is not checked when the runs ran a recorded file at a text the checkout no longer holds, whatever git says moved', () => {
    // The runs read an edit of `src/a.ts` that was reverted before the review: git names nothing since their commit.
    expect(reviewDrift(input({ head: record('head', ['src/lazy.ts']), strayed: ['src/a.ts'] }))).toEqual({ unchecked: expect.stringContaining('`src/a.ts`') });
  });

  it.todo('is not checked for a suite whose test files share a realm, Vitest\'s `isolate: false` or a reused page — needs the record to say its files shared a worker');
});

describe('the drift in words', () => {
  const code = (value: string) => `\`${value}\``;

  it('names each grown row with its test file and loaded file', () => {
    const words = driftWords(reviewDrift(input({ baseline: record('0123456789abcdef', []), head: record('head', ['src/lazy.ts']) })), code);
    expect(words).toEqual({
      sentence: "Drift from the walk against the mainline's record at `0123456789ab`: 1 test file compared, 1 row grew and 0 shrank. A row is an observed load, not a defect.",
      changed: true,
      lists: [{ label: 'Grown: loads the walk does not reach, which the baseline lacks', items: ['`test/a.test.ts` loaded `src/lazy.ts`'] }],
    });
  });

  it('says no shape change, and why a drift was not checked', () => {
    expect(driftWords(reviewDrift(input({})), code)).toMatchObject({ changed: false, lists: [], sentence: expect.stringContaining('no shape change') });
    expect(driftWords({ unchecked: 'the share has none' }, code)).toEqual({ sentence: 'Drift from the walk was not checked: the share has none.', changed: false, lists: [] });
  });
});
