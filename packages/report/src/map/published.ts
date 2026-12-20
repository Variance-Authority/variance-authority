// compass: variance-authority.report
/**
 * The map as a share line carries it: data, which whoever reads it draws with
 * this module. `decodeMap` is what lets a page draw bytes another machine
 * wrote: it gives a map of the shape the drawing reads, or nothing.
 */

import type { DrawnMap, MapArea, MapFolder, MapPackage } from './code-map.js';

/** The entry a mainline's map is published under. Carries its version. */
export const MAP_ENTRY = 'map-v1';

/** A published map. The commit it is of is its entry's. */
export interface PublishedMap {
  /** When that commit was committed, as git writes it. */
  readonly committed: string;
  readonly map: DrawnMap;
}

/** The bytes of a published map: the same for the same map of the same commit, whichever machine publishes it. */
export function encodeMap(published: PublishedMap): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(published)}\n`);
}

/** The map `bytes` carry; undefined when they are not one. */
export function decodeMap(bytes: Uint8Array): PublishedMap | undefined {
  let read: unknown;
  try {
    read = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
  return isPublished(read) ? read : undefined;
}

type Holds = (value: unknown) => boolean;
const text: Holds = (value) => typeof value === 'string';
const count: Holds = (value) => Number.isFinite(value) && (value as number) >= 0;
const maybe = (holds: Holds): Holds => (value) => value === undefined || holds(value);
const each = (holds: Holds): Holds => (value) => Array.isArray(value) && value.every(holds);
const record = (fields: Readonly<Record<string, Holds>>): Holds => (value) =>
  typeof value === 'object' && value !== null && Object.entries(fields).every(([name, holds]) => holds((value as Record<string, unknown>)[name]));

const areas = each(record({ id: text, name: text, packages: count, low: count, high: count, median: count } satisfies Record<keyof MapArea, Holds>));

/** Every count is in the order of `roles`, and a folder takes folders its own package lists. */
const foldersIn = (roles: number): Holds => (value) =>
  Array.isArray(value) &&
  value.every(record({
    folder: text,
    layer: count,
    takes: each((at) => Number.isInteger(at) && (at as number) >= 0 && (at as number) < value.length),
    counts: (counts) => each(count)(counts) && (counts as readonly number[]).length === roles,
    unlisted: count,
  } satisfies Record<keyof MapFolder, Holds>));

function isPublished(value: unknown): value is PublishedMap {
  if (!record({ committed: text, map: record({ roles: each(text) }) })(value)) return false;
  const folders = foldersIn((value as PublishedMap).map.roles.length);
  const packages = each(record({ package: text, directory: text, layer: count, takes: each(text), typeOnlyTakes: maybe(each(text)), area: maybe(text), folders: maybe(folders) } satisfies Record<keyof MapPackage, Holds>));
  return record({ map: record({ current: (held) => held === true, areas, packages }) })(value);
}
