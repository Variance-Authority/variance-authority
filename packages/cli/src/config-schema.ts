/** The shipped schema of `variance.config.json`, for the commands that say what a setting is or what it defaults to. */

// compass: variance-authority.reach

import { readFileSync } from 'node:fs';

/** What the schema says of one setting. */
export interface Setting {
  readonly description: string;
  readonly default?: unknown;
  readonly examples?: readonly unknown[];
  /** Of a section: the settings in it, and those it cannot be written without. */
  readonly properties?: Readonly<Record<string, Setting>>;
  readonly required?: readonly string[];
  /** Of a section written in one of several shapes: each, told apart by the `kind` it states. */
  readonly oneOf?: readonly Setting[];
  readonly const?: unknown;
}

type Written = Omit<Setting, 'properties' | 'oneOf'> & {
  readonly $ref?: string;
  readonly properties?: Readonly<Record<string, Written>>;
  readonly oneOf?: readonly Written[];
};

/** Every setting by name, in the schema's order. */
export function schemaSettings(): Readonly<Record<string, Setting>> {
  const { properties, $defs } = JSON.parse(readFileSync(new URL('../schema/variance.config.schema.json', import.meta.url), 'utf8')) as {
    readonly properties: Readonly<Record<string, Written>>;
    readonly $defs: Readonly<Record<string, Written>>;
  };
  const all = (settings: Readonly<Record<string, Written>>) => Object.fromEntries(Object.entries(settings).map(([name, one]) => [name, resolved(one)]));
  // A setting whose shape has a name states it as a reference, and may describe itself beside it.
  const resolved = ({ $ref, ...own }: Written): Setting => {
    const { properties: within, oneOf, ...rest } = $ref === undefined ? own : { ...$defs[$ref.slice('#/$defs/'.length)], ...own };
    return {
      ...rest,
      ...(within === undefined ? {} : { properties: all(within) }),
      ...(oneOf === undefined ? {} : { oneOf: oneOf.map(resolved) }),
    } as Setting;
  };
  return all(properties);
}

/** A value as JSON on one line, spaced as a person writes it. */
export function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  return `{ ${Object.entries(value).map(([key, held]) => `${JSON.stringify(key)}: ${inline(held)}`).join(', ')} }`;
}
