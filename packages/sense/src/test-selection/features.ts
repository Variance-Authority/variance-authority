// compass: variance-authority.reach.story
/**
 * The features a recording turns off, or on, per suite kind: the `kind` key of
 * the root variance.config.json, checked and read here. `features-hand-down.ts`
 * reads the config and the environment, and hands the answer on.
 *
 * `story.node-count` names a node by the text its children hold. The text is
 * read through `childNodes`, and jsdom 31 and older rebuild a list they handed
 * out on every later insert into its node, so a recorded test that appends rows
 * grows quadratically. Off by default there, so a project's run costs what it
 * did without the recorder; on everywhere else.
 */

import storyFeatures from '../instrument/story-features.cjs';
import { SUITE_KINDS, type SuiteKind } from './suites.js';

/** The features each kind may switch, by group. */
export const KIND_FEATURES = { story: [storyFeatures.STORY_NODE_COUNT.slice('story.'.length)] } as const;

/**
 * The switches a run goes by: those set for it, comma-separated, else those
 * its kind's config sets, else none. A set value wins whole, never merged.
 */
export function featuresFor(set: string | undefined, configured: readonly string[]): string | undefined {
  return set ?? (configured.length > 0 ? configured.join(',') : undefined);
}

/** A `kind` value its rules refuse. */
export class FeaturesError extends Error {
  constructor(
    readonly where: string,
    readonly field: string,
    readonly said: string,
  ) {
    super(`${where}: "${field}" ${said}`);
    this.name = 'FeaturesError';
  }
}

function record(value: unknown, where: string, field: string, known: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new FeaturesError(where, field, 'is an object');
  for (const key of Object.keys(value)) {
    if (!known.includes(key)) throw new FeaturesError(where, `${field}.${key}`, `is not one of ${known.join(', ')}`);
  }
  return value as Record<string, unknown>;
}

/** Check a `kind` value, and answer each kind's switches as `group.feature=on|off`. */
export function parseKindFeatures(value: unknown, where: string): ReadonlyMap<SuiteKind, readonly string[]> {
  const switches = new Map<SuiteKind, readonly string[]>();
  for (const [kind, groups] of Object.entries(record(value, where, 'kind', SUITE_KINDS))) {
    const set: string[] = [];
    for (const [group, features] of Object.entries(record(groups, where, `kind.${kind}`, Object.keys(KIND_FEATURES)))) {
      const known: readonly string[] = KIND_FEATURES[group as keyof typeof KIND_FEATURES];
      for (const [feature, on] of Object.entries(record(features, where, `kind.${kind}.${group}`, known))) {
        if (typeof on !== 'boolean') throw new FeaturesError(where, `kind.${kind}.${group}.${feature}`, 'is true or false');
        set.push(`${group}.${feature}=${on ? 'on' : 'off'}`);
      }
    }
    switches.set(kind as SuiteKind, set);
  }
  return switches;
}
