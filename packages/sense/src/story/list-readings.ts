// compass: variance-authority.reach.story
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import stories from './format.cjs';

/** The recognized readings beside one record, with retention counted under the writer's exact stem. */
export function readingsIn(directory: string): readonly {
  readonly path: string;
  readonly reading: NonNullable<ReturnType<typeof stories.readingOf>>;
  readonly retentionReached: boolean;
}[] {
  if (!existsSync(directory)) return [];
  const counts = new Map<string, number>();
  const listed = readdirSync(directory).flatMap((name) => {
    const reading = stories.readingOf(name);
    if (reading === undefined) return [];
    counts.set(reading.stem, (counts.get(reading.stem) ?? 0) + 1);
    return [{ path: join(directory, name), reading }];
  });
  return listed.map((entry) => ({ ...entry, retentionReached: counts.get(entry.reading.stem)! >= stories.READINGS }));
}
