/** Which conventions the code map names routes by, a framework's files or a router's table: the `conventions` key of the root variance.config.json. */

// compass: variance-authority.reach.relations

import { rootConfig } from './test-selection/cache-layers.js';

/** Each convention the addon reads, by the name the config turns it off by. */
export const CONVENTIONS = ['next', 'react-router', 'tanstack-router'] as const;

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

/** Check a `conventions` value, and answer the names it turns off. Pure, so the CLI parses the same value with the same rules. */
export function parseConventions(value: unknown, where: string): readonly string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ConventionsError(where, 'conventions', `must be an object, not ${JSON.stringify(value)}`);
  }
  for (const [name, read] of Object.entries(value)) {
    if (!CONVENTIONS.some((known) => known === name)) throw new ConventionsError(where, `conventions.${name}`, `is not a convention read here; the ones read are ${CONVENTIONS.map((known) => `\`${known}\``).join(', ')}`);
    if (typeof read !== 'boolean') throw new ConventionsError(where, `conventions.${name}`, `must be true or false, not ${JSON.stringify(read)}`);
  }
  return Object.entries(value).filter(([, read]) => read === false).map(([name]) => name);
}

/** The conventions the root config of `root`'s repository turns off. */
export function conventionsOff(root: string): readonly string[] {
  const config = rootConfig(root);
  if (config === undefined || config.value['conventions'] === undefined) return [];
  return parseConventions(config.value['conventions'], config.file);
}
