// compass: variance-authority.reach
/**
 * The words of a `variance proves` answer: each region with what the asked tests did under its break,
 * and what a survivor can mean. Pure: no arguments, no streams.
 */

import { regionPlace } from '@variance-authority/help/tools';
import type { ExtremeRegion, Protection } from '@variance-authority/sense/test-selection';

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

/**
 * The answer, one row per break of a region: how many of the asked tests that
 * entered it noticed the break, and the names of those that did not; one row
 * for a region that could not be broken any way. `cap` is how many breaks one
 * ask runs, named where breaks were left untried.
 */
export function protectionText({ file, test, source, tests, left, regions, pastCap, runs, took }: Protection, cap: number): string {
  const rows = regions.map(({ region, operator, verdicts, unbroken }) => {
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
    return `${head}  ${noticed}/${all.length} noticed${unsaid.length === 0 ? '' : `, ${unsaid.join(', ')}`}${survivors.length === 0 ? '' : `; survived: ${survivors.slice(0, SHOWN).join('; ')}${survivors.length > SHOWN ? `; and ${survivors.length - SHOWN} more` : ''}`}`;
  });
  // A region broken two ways is one region: its rows share where it stands.
  const broken = new Set(regions.map(({ region }) => `${region.file}\0${region.kind}\0${region.function ?? ''}\0${region.line}\0${region.end}`));
  return [
    `${[file, ...(test === undefined ? [] : [test]), ...(source === undefined ? [] : [`in ${source}`])].join('  ')}  ${plural(tests, 'test')}, ${plural(broken.size, 'region')}, ${plural(runs, 'run')} in ${((took.record + took.verify) / 1000).toFixed(1)} s`,
    '',
    ...rows,
    ...(pastCap === 0 ? [] : [`  ${plural(pastCap, 'more break')} not tried: one ask runs at most ${cap}, fewest other tests first`]),
    ...(left.length === 0 ? [] : ['', 'Tests left out of every row:', ...left.map((why) => `  ${why}`)]),
    '',
    LIMIT,
    '',
  ].join('\n');
}
