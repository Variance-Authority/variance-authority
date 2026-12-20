// compass: variance-authority.reach.story
/**
 * Where a run's feature switches come from and where they go: read from
 * `VARIANCE_AUTHORITY_FEATURES` or the root config for the suite's kind, and
 * handed to the workers through that variable, or into a page's script. What
 * the values mean is `features.ts`'s and `story-features.cts`'s.
 */

import storyFeatures from '../instrument/story-features.cjs';
import { rootConfig } from './cache-layers.js';
import { parseKindFeatures } from './features.js';
import { onlySuite, parseSuites } from './suites.js';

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
