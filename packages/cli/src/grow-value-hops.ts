// compass: variance-authority.reach
import { resolve } from 'node:path';
import type { Relations } from '@variance-authority/core/relate';
import { storyDirectory } from '@variance-authority/sense/story';
import {
  recordDigestAt, storyPlaces, valueFunctions, type GrowAreaOf, type GrowAsk, type GrowReading, type StoriesHeld,
} from '@variance-authority/sense/test-selection';
import { snapshotHops } from './snapshot-hops.js';

interface ValueHopReadings {
  readonly records: readonly { readonly at?: string; readonly snapshot?: string; readonly storySnapshot?: string }[];
  readonly readings: readonly GrowReading[];
  readonly graph: () => Promise<Relations>;
  readonly refused: readonly { readonly suite: string }[];
  readonly ask: Pick<GrowAsk, 'functions'>;
  readonly now: Pick<GrowAreaOf, 'regions' | 'changed'>;
}

/** A snapshot that was replaced or could not be opened licenses no story match. */
export function storySnapshotDigest(snapshot: string): string | undefined {
  try {
    return recordDigestAt(snapshot);
  } catch {
    return undefined;
  }
}

/** Read test-file hops from each suite snapshot that supplied the named functions’ case record. */
export async function valueHops(
  { records, readings, graph, refused, ask, now }: ValueHopReadings,
  entries: StoriesHeld['entries'] | undefined,
): Promise<StoriesHeld['hops']> {
  if (!ask.functions?.length || !entries?.length) return undefined;
  const files = new Set(valueFunctions(now).map(([, row]) => row.file));
  const measured = [];
  for (const [at, reading] of readings.entries()) {
    const { snapshot, storySnapshot, at: commit } = records[at]!;
    const byFile = new Map<string, ReadonlyMap<string, number | undefined>>();
    let places;
    if (snapshot !== undefined && storySnapshot !== undefined) {
      const tests = new Set(reading.changes.flatMap(({ regions }) => regions.flatMap(({ tests }) => tests.map(({ file }) => file))));
      places = await storyPlaces(snapshot, storySnapshot, commit, [...tests]);
      if (places !== undefined) {
        const relations = await graph();
        for (const { file, regions } of reading.changes) {
          if (!files.has(file) || regions.length === 0) continue;
          const hops = await snapshotHops(snapshot, { file }, relations).catch(() => undefined);
          if (hops !== undefined) byFile.set(file, hops);
        }
        // The placements and hop map must still describe the snapshot that supplied the case record.
        if (storySnapshotDigest(snapshot) !== storySnapshot) {
          places = undefined;
          byFile.clear();
        }
      }
    }
    measured.push({ ...reading, byFile, ...(snapshot === undefined ? {} : { stories: resolve(storyDirectory(snapshot)) }), ...(places === undefined ? {} : { places }) });
  }
  return { readings: measured, refused: refused.length > 0 };
}
