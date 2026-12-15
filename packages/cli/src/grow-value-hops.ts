// compass: variance-authority.reach
import { resolve } from 'node:path';
import type { Relations } from '@variance-authority/core/relate';
import { storyDirectory } from '@variance-authority/sense/story';
import {
  distanceToSource, recordDigestAt, storyPlaces,
  type GrowAreaOf, type GrowReading, type StoriesHeld,
} from '@variance-authority/sense/test-selection';

interface ValueHopReadings {
  readonly records: readonly { readonly at?: string; readonly snapshot?: string; readonly storySnapshot?: string }[];
  readonly readings: readonly GrowReading[];
  readonly graph: () => Promise<Relations>;
  readonly refused: readonly { readonly suite: string }[];
}

/** A snapshot that was replaced or could not be opened licenses no story match. */
export function storySnapshotDigest(snapshot: string): string | undefined {
  try {
    return recordDigestAt(snapshot);
  } catch {
    return undefined;
  }
}

/** The hop reading behind `covering --hops`, once per source file and suite of the asked functions. */
export async function valueHops({ records, readings, graph, refused }: ValueHopReadings, now: GrowAreaOf): Promise<StoriesHeld['hops']> {
  const files = new Set([...now.regions.values()].filter((row) => row.role === 'touched' && row.region === 'function').map((row) => row.file));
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
          const answer = await distanceToSource(snapshot, { file }, { relations }).catch(() => undefined);
          if (answer?.audience.recorded) byFile.set(file, new Map(answer.distances.map(({ test, hops }) => [test, hops])));
        }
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
