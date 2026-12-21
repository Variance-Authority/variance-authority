// compass: variance-authority.reach
/**
 * The words of a `variance proves` answer: each region with what the asked tests did under its break,
 * and what a survivor can mean. Pure: no arguments, no streams.
 */

import { regionPlace } from '@variance-authority/help/tools';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { ExtremeRegion, Protection } from '@variance-authority/sense/janus';
import type { Stop } from '@variance-authority/sense/janus-policy';

/** What a survivor can mean, said under every answer. */
const LIMIT = 'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.';

/** How many cases or distinct stops a region's row names. */
const SHOWN = 3;

/** `n` of a noun, singular or plural. */
const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;
const place = (region: ExtremeRegion): string => regionPlace(region.file, region);

/** Name the first cases and count the rest. */
function casesText(names: readonly string[]): string {
  const rest = names.length - SHOWN;
  return `${names.slice(0, SHOWN).join('; ')}${rest > 0 ? `; and ${rest} more` : ''}`;
}

/** What one test did under one break, as the answer carries it. */
type Verdict = Protection['regions'][number]['verdicts'] extends ReadonlyMap<string, infer Each> ? Each : never;

/** Verdicts that judged a test under a break: the rest say the run could not tell. */
const JUDGED: ReadonlySet<Verdict> = new Set<Verdict>(['survived', 'proven', 'noticed', 'failed']);

/**
 * Each test that survived a break, once, by the test file and its name as the
 * runner gives it, with the breaks it survived of those that judged it: the
 * most survived first, then by name. A row names only its first survivors.
 */
function survivorsText(file: string, regions: Protection['regions']): string[] {
  const tally = new Map<string, { survived: number; judged: number }>();
  for (const { verdicts } of regions) {
    for (const [name, verdict] of verdicts) {
      if (!JUDGED.has(verdict)) continue;
      const each = tally.get(name) ?? { survived: 0, judged: 0 };
      tally.set(name, { survived: each.survived + (verdict === 'survived' ? 1 : 0), judged: each.judged + 1 });
    }
  }
  const survivors = [...tally].filter(([, { survived }]) => survived > 0).sort(([a, m], [b, n]) => n.survived - m.survived || codeUnitOrder(a, b));
  if (survivors.length === 0) return [];
  return ['', 'Tests that survived a break, each with the breaks it survived of those that judged it:', ...survivors.map(([name, { survived, judged }]) => `  ${survived}/${judged}  ${file}  ${name}`)];
}

/** What each break of a whole region did to it, as a row says it; a fine break says its own change. */
const BROKEN: Readonly<Record<string, string>> = {
  returnsNothing: 'returns nothing',
  skipped: 'skipped',
  alwaysTaken: 'always taken',
};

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
 * The answer, one row per break of a region. A fine break's row counts the
 * asked tests that proved it, noticed it by code, and failed with no error
 * named; the row of a whole region's break counts those that failed, which
 * prove nothing. Each names the tests that survived; one row for a region that
 * could not be broken any way. Below the rows, each test that survived a break is named once.
 * `cap` is how many breaks one ask gives a run of their own, named where
 * breaks were left untried.
 */
export function protectionText({ file, test, source, tests, left, unread = [], regions, regionCount, canary, pastCap, unrepeated, repeated, runs, reused, took }: Protection, cap: number): string {
  const seconds = `${((took.record + took.verify) / 1000).toFixed(1)} s`;
  // The breaks the shared runs judged by repeating their cases, the runs the rest took, one each, and the breaks earlier asks' verdicts answered.
  const shared = repeated === 0 ? [] : [`${plural(repeated, 'break')} in shared runs${runs === 0 ? '' : runs === 1 ? ' and 1 in a run of its own' : ` and ${runs} in runs of their own`}`];
  const own = repeated > 0 || (runs === 0 && reused > 0) ? [] : [plural(runs, 'run')];
  const kept = reused === 0 ? [] : [`${plural(reused, 'break')} reused from earlier asks`];
  const parts = [...shared, ...own, ...kept];
  const ran = repeated === 0 && reused === 0 ? `${parts[0]} in ${seconds}` : `${parts.join(', ')}, ${seconds}`;
  const rows = regions.map(({ region, operator, change, verdicts, stops, unbroken, unjudgedCases }) => {
    const broken = change === undefined ? (operator === undefined ? undefined : BROKEN[operator]) : `${change.text} at column ${change.column}`;
    const replacement = unbroken === undefined ? change?.replacement : undefined;
    const edit = replacement === undefined ? '' : `, replace ${JSON.stringify(replacement.before)} with ${JSON.stringify(replacement.after)}`;
    const head = `  ${place(region)}${broken === undefined ? '' : `  ${broken}${edit}`}`;
    if (unbroken !== undefined) {
      const cases = unjudgedCases === undefined ? '' : `  not judged: ${casesText(unjudgedCases)}`;
      return `${head}  not broken: ${unbroken}${cases}`;
    }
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
    // The break of a whole region proves nothing, so its row counts failures where a fine break's counts proofs.
    const stopped = change === undefined ? `${failed.size}/${all.length} failed${stopsText(stops, failed)}` : `${proven.size}/${all.length} proven${stopsText(stops, proven)}${byCode}`;
    return `${head}  ${stopped}${unsaid.length === 0 ? '' : `; ${unsaid.join(', ')}`}${survivors.length === 0 ? '' : `; survived: ${casesText(survivors)}`}`;
  });
  return [
    `${[file, ...(test === undefined ? [] : [test]), ...(source === undefined ? [] : [`in ${source}`])].join('  ')}  ${plural(tests, 'test')}, ${plural(regionCount, 'region')}, ${ran}`,
    '',
    ...rows,
    ...(pastCap === 0 ? [] : [`  ${plural(pastCap, 'more break')} not tried: one ask gives at most ${cap} a run of their own, fewest other tests first`]),
    ...(unrepeated === 0 ? [] : [`  ${plural(unrepeated, 'fine break')} not tried: the runner repeats no case in place, the only run a fine break gets`]),
    ...survivorsText(file, regions),
    ...(canary === undefined ? [] : ['', `The canary said nothing, so no survivor is vouched for: ${canary}.`]),
    ...(left.length === 0 ? [] : ['', 'Tests left out of every break:', ...left.map((why) => `  ${why}`)]),
    ...(unread.length === 0 ? [] : ['', 'Suites with unreadable coverage', ...unread.map((why) => `  ${why}`)]),
    ...(regions.some(({ unjudgedCases }) => unjudgedCases !== undefined) ? [
      '',
      'Replay the edited source with the original test runner and select the recorded case.',
      'For a Cargo libtest case, use plain `cargo test`. Keep the original Cargo build options.',
      'Select its Cargo package and libtest target, such as `--lib` or `--test <target>`. Pass the recorded case name before `-- --exact`.',
    ] : []),
    '',
    LIMIT,
    '',
  ].join('\n');
}
