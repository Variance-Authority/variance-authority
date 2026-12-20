import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { shareFeatures, storyNodeText } from './features-hand-down.js';
import { FeaturesError, featuresFor, parseKindFeatures } from './features.js';

const VARIABLE = 'VARIANCE_AUTHORITY_FEATURES';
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
      ['unit', ['story.node-count=on']],
      ['e2e', ['story.node-count=off']],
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

describe('shareFeatures', () => {
  const kind = { unit: { story: { 'node-count': true } } };

  it('hands the workers the switches of the suite’s kind, and none of another kind', () => {
    const unit: NodeJS.ProcessEnv = {};
    shareFeatures(checkout(kind), 'fast', unit);
    const e2e: NodeJS.ProcessEnv = {};
    shareFeatures(checkout(kind), 'browser', e2e);
    expect([unit, e2e]).toEqual([{ [VARIABLE]: 'story.node-count=on' }, {}]);
  });

  it('hands nothing where the config switches nothing', () => {
    const environment: NodeJS.ProcessEnv = {};
    shareFeatures(checkout(), 'fast', environment);
    expect(environment).toEqual({});
  });

  it('derives each run again: what an earlier run handed down is not the caller’s answer', () => {
    const environment: NodeJS.ProcessEnv = {};
    shareFeatures(checkout(kind), 'fast', environment);
    shareFeatures(checkout(), 'fast', environment);
    expect(environment).toEqual({});
  });

  it('keeps a variable the caller set, even an empty one', () => {
    const environment: NodeJS.ProcessEnv = { [VARIABLE]: '' };
    shareFeatures(checkout(kind), 'fast', environment);
    expect(environment[VARIABLE]).toBe('');
  });
});

describe('storyNodeText', () => {
  it('answers the variable, else the config for the suite’s kind, else nothing', () => {
    const root = checkout({ unit: { story: { 'node-count': false } } });

    expect([
      storyNodeText(root, 'fast', { VARIANCE_AUTHORITY_FEATURES: 'story.node-count=on' }),
      storyNodeText(root, 'fast', {}),
      storyNodeText(root, 'browser', {}),
    ]).toEqual([true, false, undefined]);
  });
});

describe('featuresFor', () => {
  it('takes the set switches whole, else the kind’s, else none', () => {
    expect([featuresFor('story.node-count=off', ['story.node-count=on']), featuresFor(undefined, ['story.node-count=on']), featuresFor(undefined, []), featuresFor('', ['story.node-count=on'])]).toEqual([
      'story.node-count=off',
      'story.node-count=on',
      undefined,
      '',
    ]);
  });
});
