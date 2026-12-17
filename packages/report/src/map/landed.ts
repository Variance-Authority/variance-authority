// compass: variance-authority.report
/** How many commits of a window changed each package, as a page carries it. */

/** The commits counted, or why none were read. */
export type ViewLanded =
  | { readonly unread: string }
  | {
      /** The ref the commits were read from, as a person names it, such as `origin/main`. */
      readonly mainline: string;
      /** The first day of the window, `YYYY-MM-DD`. */
      readonly after: string;
      /** Whether the clone may hold less of the window than the remote does. */
      readonly shallow: boolean;
      /** The commits in the window, and how many of them changed source of a package of the map. */
      readonly read: number;
      readonly counted: number;
      /** By directory, as the map spells it; a package no counted commit changed has none. */
      readonly commits: Readonly<Record<string, number>>;
    };

/** What was counted in one sentence, above the picture. */
export function landedSaid(landed: ViewLanded): string {
  if ('unread' in landed) return `not read: ${landed.unread}`;
  const { mainline, after, shallow, read, counted } = landed;
  const cut = shallow ? '; this is a shallow clone, so the commits it was not fetched with are not counted' : '';
  return `${counted} of the ${read} on ${mainline} since ${after} changed source of a package here${cut}`;
}

/** Why no commit can be drawn; nothing where one can. */
export function landedAbsent(landed: ViewLanded): string | undefined {
  if ('unread' in landed) return landed.unread;
  return Object.keys(landed.commits).length > 0 ? undefined : `no commit ${landed.shallow ? 'this shallow clone holds ' : ''}since ${landed.after} changed source of a package here`;
}

/** The counts there are, the fewest first, in at most `most` runs of as equal a number of counts as they divide into. */
export function runsOf(counts: Iterable<number>, most: number): readonly (readonly [low: number, high: number])[] {
  const there = [...new Set(counts)].sort((a, b) => a - b);
  const steps = Math.min(there.length, most);
  const runs: [number, number][] = [];
  there.forEach((count, at) => {
    const run = Math.floor((at * steps) / there.length);
    if (runs[run] === undefined) runs.push([count, count]);
    else runs[run]![1] = count;
  });
  return runs;
}
