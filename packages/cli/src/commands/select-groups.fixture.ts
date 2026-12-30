import type { Stand } from '@variance-authority/sense/stands';
import type { InstallDiff } from './installed.js';

/** The tests that last ran at one commit, and what changed from there to the tree. */
export interface Group {
  /** The stand they last ran at; absent for the tests read from the journal's commit. */
  readonly stand?: Stand;
  /** The change from there to the tree, with no context lines; absent when git could not write it. */
  readonly diff?: string;
  /** The files the group's change names; without a diff, those changed since the mainline's merge base (`withFallbackChange`). */
  readonly changed: readonly string[];
  /** Without a diff, the commit `changed` was read from instead, where one was found. */
  readonly base?: string;
}

/** What the record cannot answer of a group's change: all of it unread, its install not compared, or what the suite rests on moved by it, which alone runs it whole. */
export type Hit =
  | ({ readonly kind: 'undiffable' } & Partial<Unreached>)
  | ({ readonly kind: 'install' } & Unreached);

/**
 * The groups with a part of their change the record cannot answer, because the
 * change, install comparison or install reach could not be established. `installs` is keyed by the stand,
 * `undefined` for the journal's own. With `indexRefusal` the graph is an
 * older commit's, which cannot say what a changed install reaches.
 */
export function unreadHits(
  groups: readonly Group[],
  installs: ReadonlyMap<Stand | undefined, InstallDiff | undefined>,
  indexRefusal: string | undefined,
): Map<Group, Hit> {
  const hits = new Map<Group, Hit>();
  for (const group of groups) {
    const unreached = unreachedInstall(installs.get(group.stand), indexRefusal);
    if (group.diff === undefined) hits.set(group, { kind: 'undiffable', ...unreached });
    else if (unreached !== undefined) hits.set(group, { kind: 'install', ...unreached });
  }
  return hits;
}

/** Why an install's reach is not known: it was not compared, so nothing is reached, or it was and the graph is an `older` commit's, whose importers still are. */
export interface Unreached {
  readonly whole: string;
  readonly older?: true;
}

/** Why the files `installed` moved are not all known: it was not compared, or it moved and `indexRefusal` leaves the graph at an older commit. */
export function unreachedInstall(installed: InstallDiff | undefined, indexRefusal: string | undefined): Unreached | undefined {
  if (installed === undefined) return undefined;
  if ('whole' in installed) return { whole: installed.whole };
  if (indexRefusal === undefined || installed.packages.length + installed.moved.length === 0) return undefined;
  return { whole: `${indexRefusal}, so the changed install's reach could not be established`, older: true };
}
