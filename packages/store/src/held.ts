// compass: variance-authority.retention

import type { Dirent } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { append } from '@variance-authority/core/append';
import type { Digest } from '@variance-authority/core/format';
import { orAbsent } from './absent.js';
import { identityOfPartition } from './legacy.js';
import type { BaselineKey } from '@variance-authority/raster';
import type { BaselinePathTemplate } from './path-template.js';

/**
 * What a file-backed store holds and the plan did not name (ADR-0063).
 *
 * Split from `durable.ts` because nothing here decides a verdict: it is a
 * directory walk and a naming rule.
 */

export interface HeldQuery {
  /** The template this store places by. */
  readonly template: BaselinePathTemplate;
  /** The engine family asking, as the template spells it into a path. */
  readonly engine: string;
  /** The identity asking, whose old-layout partitions are its own. */
  readonly digest: Digest;
  /** Paths under the root, without extension, that the plan addresses. */
  readonly planned: ReadonlySet<string>;
  /** Whether a path is a width of a subject whose widths this run never learned. */
  readonly widened?: (path: string) => boolean;
}

/**
 * The paths of every width of these subjects, as one question per path.
 *
 * Each subject's widths are one pattern from the template. Bucketed by the path
 * with its numbers blanked, so a held path is tried against the patterns that
 * could match it rather than against every story in the suite.
 */
export function anyWidthOf(
  template: BaselinePathTemplate,
  engine: string,
  subjects: readonly ((width: number) => BaselineKey)[],
): (path: string) => boolean {
  const buckets = new Map<string, RegExp[]>();
  for (const at of subjects) {
    const pattern = template.widths(at, engine);
    if (pattern === undefined) continue;
    const bucket = blanked(template.render(at(0), engine));
    append(buckets, bucket, pattern);
  }
  return (path) => buckets.get(blanked(path))?.some((pattern) => pattern.test(path)) ?? false;
}

function blanked(path: string): string {
  return path.replace(/\d+/g, '0');
}

/**
 * The names held under the root that no planned key addresses, in code-unit order.
 *
 * Two kinds are held. A record at a path the template renders for this engine
 * is named by that path, which is already the name a person reads. A record in
 * this identity's partition of the old layout is named by its directories and
 * its decoded leaf, the partition left out because the caller knows which
 * renderer it asked about.
 *
 * Records rather than images: a subject approved with no pixels has a record
 * and no image, and a scan of images would report it as never approved.
 */
export async function held(root: string, query: HeldQuery): Promise<readonly string[]> {
  // bound: the records no planned path addresses, and the entries of one partition.
  const found: string[] = [];
  const named = query.template.source.split('/');
  const enters = (name: string): boolean =>
    searched(name) && identityOfPartition(name) === undefined && (!name.startsWith('.') || named.includes(name));
  for await (const { directory, under, entries } of walk(root, enters)) {
    for (const entry of entries) {
      if (isRecord(entry)) {
        const stem = pathOf(under, entry);
        if (!query.template.matches(stem, query.engine) || query.planned.has(stem)) continue;
        if (query.widened?.(stem) !== true) found.push(stem);
        continue;
      }
      if (!entry.isDirectory() || identityOfPartition(entry.name) !== query.digest) continue;
      const path = beneath(under, entry.name);
      const inside = await orAbsent(() => readdir(join(directory, entry.name), { withFileTypes: true }), directory);
      for (const record of inside ?? []) {
        if (!isRecord(record)) continue;
        const leaf = record.name.slice(0, -'.json'.length);
        if (query.planned.has(`${path}/${leaf}`)) continue;
        found.push(beneath(under, decoded(leaf)));
      }
    }
  }
  return found.sort();
}

/** The path of every record under the root, whoever wrote it, in the directories `enters` allows. */
export async function* recordPaths(root: string, enters: (name: string) => boolean): AsyncGenerator<string> {
  for await (const { under, entries } of walk(root, enters)) {
    for (const entry of entries) if (isRecord(entry)) yield pathOf(under, entry);
  }
}

/**
 * Whether any record is under the root. It stops at the first one, and passes
 * over the render cache, which a first run fills as it paints.
 */
export async function holdsAny(root: string): Promise<boolean> {
  for await (const _path of recordPaths(root, searched)) return true;
  return false;
}

/** A record's path under the root, without its extension. */
function pathOf(under: string, record: Dirent): string {
  return beneath(under, record.name.slice(0, -'.json'.length));
}

/** A name's path under the root, given its directory's. The root's own is empty. */
function beneath(under: string, name: string): string {
  return under === '' ? name : `${under}/${name}`;
}

/**
 * Whether a store in use is searched in a directory of this name. Not in
 * `node_modules`, and not in `by-document`, the render cache, which is keyed by
 * document digest and names no subject.
 */
function searched(name: string): boolean {
  return name !== 'node_modules' && name !== 'by-document';
}

/** One directory of the store, and its path under the root. */
interface Walked {
  readonly directory: string;
  readonly under: string;
  readonly entries: readonly Dirent[];
}

/**
 * Every directory under `directory` that may hold a record, each before those
 * inside it. One walk serves every layout, because a template with `{dir}`
 * places baselines anywhere in the repository and an old `beside` partition
 * could be anywhere too.
 *
 * `enters` refuses a directory by name. {@link held} refuses, beyond what
 * {@link searched} does, one whose name starts with `.` unless the template
 * names it, and a partition, which it reads itself when it is its own
 * identity's — baselines of another are ones this run has no opinion about.
 */
async function* walk(directory: string, enters: (name: string) => boolean, under = ''): AsyncGenerator<Walked> {
  // bound: the entries of the directories above the one being read.
  const entries = await orAbsent(() => readdir(directory, { withFileTypes: true }), directory);
  if (entries === null) return;
  yield { directory, under, entries };
  for (const entry of entries) {
    if (!entry.isDirectory() || !enters(entry.name)) continue;
    yield* walk(join(directory, entry.name), enters, beneath(under, entry.name));
  }
}

function isRecord(entry: Dirent): boolean {
  return entry.isFile() && entry.name.endsWith('.json');
}

/**
 * The old flat layout percent-encoded the whole id into the leaf, and cut a
 * long one short with a digest, which can leave half an escape. A name that
 * will not decode is reported as it is spelled on disk.
 */
function decoded(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}
