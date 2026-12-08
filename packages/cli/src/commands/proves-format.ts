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

/** What each break of a whole region did to it, as a row says it; a fine break says its own change. */
const BROKEN: Readonly<Record<string, string>> = {
  returnsNothing: 'returns nothing',
  skipped: 'skipped',
  alwaysTaken: 'always taken',
};

/** What a predicted row says the record answers for its region. */
const PREDICTED: Readonly<Record<NonNullable<Protection['regions'][number]['predicted']>, string>> = {
  noExpectRan: 'no expect ran on its tests\' last pass, so nothing proves it',
};

/** Why `n` of the `of` asked tests leave their regions to be broken. */
const uncountedText = (n: number, of: number): string =>
  `${n} of ${plural(of, 'test')} ${n === 1 ? 'carries no assertion count for its last attempt in the record, so no region it entered is predicted.' : 'carry no assertion count for their last attempt in the record, so no region they entered is predicted.'}`;

/** How a stop reads in a row. */
const stopWords = (stop: Stop): string => (stop === 'timedOut' ? 'timed out' : `at ${stop.at}`);

/** How the tests named in `of` stopped, where their records say, counted by how, the most first, as many hows as {@link SHOWN} and the rest counted together. */
function stopsText(stops: ReadonlyMap<string, Stop>, of: ReadonlySet<string>): string {
  const counted = new Map<string, number>();
  for (const [name, stop] of stops) if (of.has(name)) counted.set(stopWords(stop), (counted.get(stopWords(stop)) ?? 0) + 1);
  const hows = [...counted].sort(([a, m], [b, n]) => n - m || codeUnitOrder(a, b));
  if (hows.length === 0) return '';
  const rest = hows.slice(SHOWN).reduce((sum, [, n]) => sum + n, 0);
  return `: ${hows.slice(0, SHOWN).map(([how, n]) => `${n} ${how}`).join(', ')}${rest === 0 ? '' : `, and ${rest} more`}`;
}

/**
 * The answer, one row per break of a region, labelled verified: how many of
 * the asked tests that entered it proved the break by failing at an assertion
 * of the test file, how many noticed it by failing at any other error, how
 * many failed at an error their runner names nothing of, and the names of
 * those that did not; one row labelled predicted for a region the record answers
 * with no break run; one row for a region that could not be broken any way.
 * `cap` is how many breaks one ask gives a run of their own, named where
 * breaks were left untried; the tests with no assertion count are counted.
 */
export function protectionText({ file, test, source, tests, left, regions, regionCount, canary, pastCap, unrepeated, repeated, runs, reused, uncounted, took }: Protection, cap: number): string {
  const seconds = `${((took.record + took.verify) / 1000).toFixed(1)} s`;
  // The breaks the shared runs judged by repeating their cases, the runs the rest took, one each, and the breaks earlier asks' verdicts answered.
  const shared = repeated === 0 ? [] : [`${plural(repeated, 'break')} in shared runs${runs === 0 ? '' : runs === 1 ? ' and 1 in a run of its own' : ` and ${runs} in runs of their own`}`];
  const own = repeated > 0 || (runs === 0 && reused > 0) ? [] : [plural(runs, 'run')];
  const kept = reused === 0 ? [] : [`${plural(reused, 'break')} reused from earlier asks`];
  const parts = [...shared, ...own, ...kept];
  const ran = repeated === 0 && reused === 0 ? `${parts[0]} in ${seconds}` : `${parts.join(', ')}, ${seconds}`;
  const rows = regions.map(({ region, operator, change, verdicts, stops, unbroken, predicted }) => {
    const broken = change === undefined ? (operator === undefined ? undefined : BROKEN[operator]) : `${change.text} at column ${change.column}`;
    const head = `  ${place(region)}${broken === undefined ? '' : `  ${broken}`}`;
    if (unbroken !== undefined) return `${head}  not broken: ${unbroken}`;
    if (predicted !== undefined) return `${head}  predicted: ${PREDICTED[predicted]}`;
    const all = [...verdicts];
    const named = (verdict: string): ReadonlySet<string> => new Set(all.filter(([, each]) => each === verdict).map(([name]) => name));
    const proven = named('proven');
    const noticed = named('noticed');
    const failed = named('failed');
    const survivors = all.filter(([, verdict]) => verdict === 'survived').map(([name]) => name);
    const count = (verdict: string, words: string): string[] => {
      const n = all.filter(([, each]) => each === verdict).length;
      return n === 0 ? [] : [`${n} ${words}`];
    };
    const unsaid = [...count('hung', 'hung'), ...count('notReached', 'not reached'), ...count('unjudged', 'not judged')];
    const byCode = `${noticed.size === 0 ? '' : `; ${noticed.size} noticed by code${stopsText(stops, noticed)}`}${failed.size === 0 ? '' : `; ${failed.size} failed with no error named${stopsText(stops, failed)}`}`;
    return `${head}  verified: ${proven.size}/${all.length} proven${stopsText(stops, proven)}${byCode}${unsaid.length === 0 ? '' : `; ${unsaid.join(', ')}`}${survivors.length === 0 ? '' : `; survived: ${survivors.slice(0, SHOWN).join('; ')}${survivors.length > SHOWN ? `; and ${survivors.length - SHOWN} more` : ''}`}`;
  });
  return [
    `${[file, ...(test === undefined ? [] : [test]), ...(source === undefined ? [] : [`in ${source}`])].join('  ')}  ${plural(tests, 'test')}, ${plural(regionCount, 'region')}, ${ran}`,
    '',
    ...rows,
    ...(pastCap === 0 ? [] : [`  ${plural(pastCap, 'more break')} not tried: one ask gives at most ${cap} a run of their own, fewest other tests first`]),
    ...(unrepeated === 0 ? [] : [`  ${plural(unrepeated, 'fine break')} not tried: the runner repeats no case in place, the only run a fine break gets`]),
    ...(uncounted === 0 ? [] : ['', uncountedText(uncounted, tests)]),
    ...(canary === undefined ? [] : ['', `The canary said nothing, so no survivor is vouched for: ${canary}.`]),
    ...(left.length === 0 ? [] : ['', 'Tests left out of every break:', ...left.map((why) => `  ${why}`)]),
    '',
    LIMIT,
    '',
  ].join('\n');
}
