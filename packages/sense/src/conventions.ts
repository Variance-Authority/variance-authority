/** Which conventions the code map names routes by, a framework's files or a router's table: the `conventions` key of the root variance.config.json. */

// compass: variance-authority.reach.relations

import { nativePaths } from './package-owner.js';
import { rootConfig } from './test-selection/cache-layers.js';

/** A `conventions` value its rules refuse. */
export class ConventionsError extends Error {
  constructor(
    readonly where: string,
    readonly field: string,
    readonly said: string,
  ) {
    super(`${where}: "${field}" ${said}`);
    this.name = 'ConventionsError';
  }
}

/**
 * Check a `conventions` value, and answer the names it turns off. The rules are
 * the addon's one reader's, so the CLI, `orient --roles` and `discover` refuse
 * one value alike; this words its refusal with the file it is in.
 */
export function parseConventions(value: unknown, where: string): readonly string[] {
  const read = nativePaths().readConventions(JSON.stringify(value) ?? 'null');
  if (read.off === undefined || read.off === null) throw new ConventionsError(where, read.field ?? 'conventions', read.said ?? 'is refused');
  return read.off;
}

/** The conventions the root config of `root`'s repository turns off. */
export function conventionsOff(root: string): readonly string[] {
  const config = rootConfig(root);
  if (config === undefined || config.value['conventions'] === undefined) return [];
  return parseConventions(config.value['conventions'], config.file);
}
