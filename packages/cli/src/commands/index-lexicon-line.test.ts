import { describe, expect, it } from 'vitest';
import { lexiconLine, type LexiconRefresh } from './index-command.js';

/**
 * The dependency lexicon's line of `variance index`, from the outcome the
 * refresh reports: left alone, kept, kept under new stamps, or made again.
 * The line never infers the outcome from the other counts.
 */

function refreshed(outcome: LexiconRefresh['outcome'], appended: number, restamped: number): LexiconRefresh {
  return {
    path: 'lexicon', sites: 'sites', packages: 3, entrypoints: 2, reused: 1, unavailable: 0,
    ...(outcome === 'made' ? { unresolved: 0 } : {}),
    unchanged: outcome === 'unchanged', appended, rebuilt: false, restamped, outcome,
  };
}

describe('the dependency lexicon line', () => {
  it('says what became of the catalogue, as the refresh reports it', () => {
    expect(lexiconLine(refreshed('unchanged', 0, 0))).toBe(
      'dependency lexicon: unchanged, nothing read: 3 workspace-dependency pairs, 2 public entrypoints, 0 unavailable, at lexicon');
    expect(lexiconLine(refreshed('kept', 1, 0))).toBe(
      'dependency lexicon: 1 changed source file read: kept: 3 workspace-dependency pairs, 2 public entrypoints, 1 reused, 0 unavailable, at lexicon');
    expect(lexiconLine(refreshed('restamped', 0, 2))).toBe(
      'dependency lexicon: kept, 2 edited manifests stamped again: 3 workspace-dependency pairs, 2 public entrypoints, 1 reused, 0 unavailable, at lexicon');
    expect(lexiconLine(refreshed('made', 2, 0))).toBe(
      'dependency lexicon: 2 changed source files read: 3 workspace-dependency pairs, 2 public entrypoints, 1 reused, 0 unavailable, at lexicon');
  });

  it('reads a made catalogue that resolved every entry as made, not kept', () => {
    const { unresolved: _, ...without } = refreshed('made', 0, 0);
    expect(lexiconLine(without)).toBe(
      'dependency lexicon: 3 workspace-dependency pairs, 2 public entrypoints, 1 reused, 0 unavailable, at lexicon');
  });
});
