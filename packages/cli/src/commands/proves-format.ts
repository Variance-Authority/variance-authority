// compass: variance-authority.reach
/**
 * The words of a `variance proves` answer: each region with what the asked tests did under its break,
 * and what a survivor can mean. Pure: no arguments, no streams.
 */

import { regionPlace } from '@variance-authority/help/tools';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { ExtremeRegion, Protection, Stop } from '@variance-authority/sense/test-selection';

/** What a survivor can mean, said under every answer. */
const LIMIT = 'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.';

/** How many surviving tests a region's row names. */
const SHOWN = 3;

/** `n` of a noun, singular or plural. */
const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;
const place = (region: ExtremeRegion): string => regionPlace(region.file, region);

/** What each break did to the region, as a row says it. */
const BROKEN: Readonly<Record<NonNullable<Protection['regions'][number]['operator']>, string>> = {
  returnsNothing: 'returns nothing',
  throws: 'throws',
  skipped: 'skipped',
  alwaysTaken: 'always taken',
};

/** How a stop reads in a row. */
const stopWords = (stop: Stop): string => (stop === 'onBreak' ? 'on the break' : stop === 'timedOut' ? 'timed out' : `at ${stop.at}`);

/** How the tests that noticed a break stopped, where their records say, counted by how, the most first, as many hows as {@link SHOWN} and the rest counted together. */
function stopsText(stops: ReadonlyMap<string, Stop>): string {
  const counted = new Map<string, number>();
  for (const stop of stops.values()) counted.set(stopWords(stop), (counted.get(stopWords(stop)) ?? 0) + 1);
  const hows = [...counted].sort(([a, m], [b, n]) => n - m || codeUnitOrder(a, b));
  if (hows.length === 0) return '';
  const rest = hows.slice(SHOWN).reduce((sum, [, n]) => sum + n, 0);
  return `: ${hows.slice(0, SHOWN).map(([how, n]) => `${n} ${how}`).join(', ')}${rest === 0 ? '' : `, and ${rest} more`}`;
}

/**
 * The answer, one row per break of a region: how many of the asked tests that
 * entered it noticed the break, and the names of those that did not; one row
 * for a region that could not be broken any way. `cap` is how many breaks one
 * ask gives a run of their own, named where breaks were left untried.
 */
export function protectionText({ file, test, source, tests, left, regions, regionCount, canary, pastCap, repeated, runs, reused, took }: Protection, cap: number): string {
  const seconds = `${((took.record + took.verify) / 1000).toFixed(1)} s`;
  // The breaks the shared runs judged by repeating their cases, the runs the rest took, one each, and the breaks earlier asks' verdicts answered.
  const shared = repeated === 0 ? [] : [`${plural(repeated, 'break')} in shared runs${runs === 0 ? '' : runs === 1 ? ' and 1 in a run of its own' : ` and ${runs} in runs of their own`}`];
  const own = repeated > 0 || (runs === 0 && reused > 0) ? [] : [plural(runs, 'run')];
  const kept = reused === 0 ? [] : [`${plural(reused, 'break')} reused from earlier asks`];
  const parts = [...shared, ...own, ...kept];
  const ran = repeated === 0 && reused === 0 ? `${parts[0]} in ${seconds}` : `${parts.join(', ')}, ${seconds}`;
  const rows = regions.map(({ region, operator, verdicts, stops, unbroken }) => {
    const head = `  ${place(region)}${operator === undefined ? '' : `  ${BROKEN[operator]}`}`;
    if (unbroken !== undefined) return `${head}  not broken: ${unbroken}`;
    const all = [...verdicts];
    const noticed = all.filter(([, verdict]) => verdict === 'noticed').length;
    const survivors = all.filter(([, verdict]) => verdict === 'survived').map(([name]) => name);
    const count = (verdict: string, words: string): string[] => {
      const n = all.filter(([, each]) => each === verdict).length;
      return n === 0 ? [] : [`${n} ${words}`];
    };
    const unsaid = [...count('hung', 'hung'), ...count('notReached', 'not reached'), ...count('unjudged', 'not judged')];
    return `${head}  ${noticed}/${all.length} noticed${stopsText(stops)}${unsaid.length === 0 ? '' : `; ${unsaid.join(', ')}`}${survivors.length === 0 ? '' : `; survived: ${survivors.slice(0, SHOWN).join('; ')}${survivors.length > SHOWN ? `; and ${survivors.length - SHOWN} more` : ''}`}`;
  });
  return [
    `${[file, ...(test === undefined ? [] : [test]), ...(source === undefined ? [] : [`in ${source}`])].join('  ')}  ${plural(tests, 'test')}, ${plural(regionCount, 'region')}, ${ran}`,
    '',
    ...rows,
    ...(pastCap === 0 ? [] : [`  ${plural(pastCap, 'more break')} not tried: one ask gives at most ${cap} a run of their own, fewest other tests first`]),
    ...(canary === undefined ? [] : ['', `The canary said nothing, so no survivor is vouched for: ${canary}.`]),
    ...(left.length === 0 ? [] : ['', 'Tests left out of every row:', ...left.map((why) => `  ${why}`)]),
    '',
    LIMIT,
    '',
  ].join('\n');
}
