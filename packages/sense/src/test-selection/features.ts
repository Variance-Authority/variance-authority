// compass: variance-authority.reach.story
/**
 * The features a recording turns off, or on, per suite kind: the `kind` key of
 * the root variance.config.json, or `VARIANCE_AUTHORITY_FEATURES`.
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
export const KIND_FEATURES = { story: ['node-count'] } as const;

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

/**
 * Whether a story page script built here names a node by its text: what
 * `VARIANCE_AUTHORITY_FEATURES` says, else what the root config sets for
 * `suite`'s kind, else undefined, which leaves the page its default. A page
 * inherits no environment, so its script carries the answer.
 */
export function storyNodeText(root: string, suite: string | undefined, environment: NodeJS.ProcessEnv = process.env): boolean | undefined {
  const asked = storyFeatures.nodeCount(environment[storyFeatures.FEATURES_VARIABLE]);
  if (asked !== undefined) return asked;
  return storyFeatures.nodeCount(kindSwitches(root, suite).join(','));
}

/** The switches the root config sets for `suite`'s kind, as `group.feature=on|off`. */
function kindSwitches(root: string, suite: string | undefined): readonly string[] {
  const config = rootConfig(root);
  const declared = config?.value['suites'] === undefined ? undefined : parseSuites(config.value['suites'], config.file);
  const name = suite ?? onlySuite(declared);
  const kind = declared?.find((one) => one.name === name)?.kind;
  return kind === undefined || config?.value['kind'] === undefined ? [] : (parseKindFeatures(config.value['kind'], config.file).get(kind) ?? []);
}

/** The value each environment last got from {@link shareFeatures}, so a later run tells its own hand-down from the caller's. */
const handedDown = new WeakMap<NodeJS.ProcessEnv, string | undefined>();

/**
 * Hand the switches the root config sets for `suite`'s kind to the workers a
 * run is about to start, through `VARIANCE_AUTHORITY_FEATURES`, which they
 * inherit. A variable the caller set stays; one an earlier run handed down is
 * derived again.
 */
export function shareFeatures(root: string, suite: string | undefined, environment: NodeJS.ProcessEnv = process.env): void {
  const variable = storyFeatures.FEATURES_VARIABLE;
  const current = environment[variable];
  if (current !== undefined && !(handedDown.has(environment) && handedDown.get(environment) === current)) return;
  const set = kindSwitches(root, suite);
  const value = set.length > 0 ? set.join(',') : undefined;
  if (value === undefined) delete environment[variable];
  else environment[variable] = value;
  handedDown.set(environment, value);
}
