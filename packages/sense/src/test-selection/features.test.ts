import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FeaturesError, parseKindFeatures, storyNodeText } from './features.js';

const made: string[] = [];
afterAll(() => {
  for (const directory of made) rmSync(directory, { recursive: true, force: true });
});

/** A checkout whose root config declares a `unit` and an `e2e` suite and says `kind`, or nothing of it. */
function checkout(kind?: unknown): string {
  const root = mkdtempSync(join(tmpdir(), 'variance-authority-features-'));
  made.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  const suites = { fast: { kind: 'unit' }, browser: { kind: 'e2e' } };
  writeFileSync(join(root, 'variance.config.json'), JSON.stringify(kind === undefined ? { suites } : { suites, kind }));
  return root;
}

describe('parseKindFeatures', () => {
  it('answers each kind’s switches', () => {
    const switches = parseKindFeatures({ unit: { story: { 'node-count': true } }, e2e: { story: { 'node-count': false } } }, 'variance.config.json');
    expect([...switches]).toEqual([
      ['unit', new Map([['story.node-count', true]])],
      ['e2e', new Map([['story.node-count', false]])],
    ]);
  });

  it.each([
    [[], /"kind" is an object/],
    [{ unknown: {} }, /"kind.unknown" is not one of unit/],
    [{ unit: { page: {} } }, /"kind.unit.page" is not one of story/],
    [{ unit: { story: { 'happy-dom': true } } }, /"kind.unit.story.happy-dom" is not one of node-count/],
    [{ unit: { story: { 'node-count': 'yes' } } }, /true or false/],
  ])('refuses %j', (value, said) => {
    expect(() => parseKindFeatures(value, 'variance.config.json')).toThrow(FeaturesError);
    expect(() => parseKindFeatures(value, 'variance.config.json')).toThrow(said);
  });
});

describe('storyNodeText', () => {
  it('answers what the root config sets for the suite’s kind, else nothing', () => {
    const root = checkout({ unit: { story: { 'node-count': false } } });

    expect([storyNodeText(root, 'fast'), storyNodeText(root, 'browser'), storyNodeText(checkout(), 'fast')]).toEqual([false, undefined, undefined]);
  });

  it('leaves the default to a run whose suite the root config does not single out', () => {
    const root = checkout({ unit: { story: { 'node-count': false } } });

    expect([storyNodeText(root, 'slow'), storyNodeText(root, undefined)]).toEqual([undefined, undefined]);
  });
});
