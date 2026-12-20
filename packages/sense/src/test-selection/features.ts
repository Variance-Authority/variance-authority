// compass: variance-authority.reach.story
/**
 * The features a recording turns off, or on, per suite kind: the `kind` key of
 * the root variance.config.json. A run reads it once and carries the answer to
 * its workers on the story-run stamp, and into a page's script.
 *
 * `story.node-count` names a node by the text its children hold. The text is
 * read through `childNodes`, and jsdom 31 and older rebuild a list they handed
 * out on every later insert into its node, so a recorded test that appends rows
 * grows quadratically. Off by default there, so a project's run costs what it
 * did without the recorder; on everywhere else.
 */

import storyFeatures from '../instrument/story-features.cjs';
import { rootConfig } from './cache-layers.js';
import { onlySuite, parseSuites, SUITE_KINDS, type SuiteKind } from './suites.js';

/** The features each kind may switch, by group. */
export const KIND_FEATURES = { story: [storyFeatures.STORY_NODE_COUNT.slice('story.'.length)] } as const;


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

/** Check a `kind` value, and answer each kind's switches by `group.feature`. */
export function parseKindFeatures(value: unknown, where: string): ReadonlyMap<SuiteKind, ReadonlyMap<string, boolean>> {
  const switches = new Map<SuiteKind, ReadonlyMap<string, boolean>>();
  for (const [kind, groups] of Object.entries(record(value, where, 'kind', SUITE_KINDS))) {
    const set = new Map<string, boolean>();
    for (const [group, features] of Object.entries(record(groups, where, `kind.${kind}`, Object.keys(KIND_FEATURES)))) {
      const known: readonly string[] = KIND_FEATURES[group as keyof typeof KIND_FEATURES];
      for (const [feature, on] of Object.entries(record(features, where, `kind.${kind}.${group}`, known))) {
        if (typeof on !== 'boolean') throw new FeaturesError(where, `kind.${kind}.${group}.${feature}`, 'is true or false');
        set.set(`${group}.${feature}`, on);
      }
    }
    switches.set(kind as SuiteKind, set);
  }
  return switches;
}

/**
 * Whether `suite`'s kind names a story node by its text, as the root config
 * switches it; undefined where it says nothing, which leaves the page watch
 * its default. A run asks once.
 */
export function storyNodeText(root: string, suite: string | undefined): boolean | undefined {
  const config = rootConfig(root);
  if (config?.value['kind'] === undefined) return undefined;
  const declared = config.value['suites'] === undefined ? undefined : parseSuites(config.value['suites'], config.file);
  const name = suite ?? onlySuite(declared);
  const kind = declared?.find((one) => one.name === name)?.kind;
  return kind === undefined ? undefined : parseKindFeatures(config.value['kind'], config.file).get(kind)?.get(storyFeatures.STORY_NODE_COUNT);
}
