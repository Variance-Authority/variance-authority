// compass: variance-authority.reach.story
/**
 * What a recording does only where a repository asks for it: the `support` key
 * of the root variance.config.json, or `VARIANCE_AUTHORITY_SUPPORT`.
 *
 * `jsdom-node-count` names a node by its text under jsdom too. The text is read
 * through `childNodes`, and jsdom rebuilds a list it handed out on every later
 * insert into its node, so a recorded test that appends rows grows
 * quadratically. Off by default, so a project's run costs what it did without
 * the recorder; on for a repository whose jsdom counts a stale list without
 * rebuilding it (thearnica/jsdom#1), or that wants the names at that cost.
 */

import storySupport from '../instrument/story-support.cjs';
import { rootConfig } from './cache-layers.js';

/** Names what is supported, comma-separated; set, it wins over the config, and empty turns everything off. */
export const SUPPORT_VARIABLE = storySupport.SUPPORT_VARIABLE;

/** What `support` may turn on. */
export const SUPPORTS = [storySupport.JSDOM_NODE_COUNT] as const;

/** One name of {@link SUPPORTS}. */
export type Support = (typeof SUPPORTS)[number];

/** A `support` value its rules refuse. */
export class SupportError extends Error {
  constructor(
    readonly where: string,
    readonly field: string,
    readonly said: string,
  ) {
    super(`${where}: "${field}" ${said}`);
    this.name = 'SupportError';
  }
}

/** Check a `support` value, and answer the names it turns on. */
export function parseSupport(value: unknown, where: string): readonly Support[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new SupportError(where, 'support', 'is an object whose keys are names and whose values are true or false');
  }
  const on: Support[] = [];
  for (const [name, set] of Object.entries(value)) {
    if (!(SUPPORTS as readonly string[]).includes(name)) throw new SupportError(where, `support.${name}`, `is not one of ${SUPPORTS.join(', ')}`);
    if (typeof set !== 'boolean') throw new SupportError(where, `support.${name}`, 'is true or false');
    if (set) on.push(name as Support);
  }
  return on;
}

/**
 * Hand the root config's `support` to the workers a run is about to start,
 * through {@link SUPPORT_VARIABLE}, which they inherit. A variable already set
 * is the caller's answer and stays.
 */
export function shareSupport(root: string, environment: NodeJS.ProcessEnv = process.env): void {
  if (environment[SUPPORT_VARIABLE] !== undefined) return;
  const config = rootConfig(root);
  if (config === undefined || config.value['support'] === undefined) return;
  const on = parseSupport(config.value['support'], config.file);
  if (on.length > 0) environment[SUPPORT_VARIABLE] = on.join(',');
}
