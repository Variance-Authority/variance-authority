// compass: variance-authority.reach
/**
 * The words of a `variance proves` answer: what it found under each verdict,
 * and what a survivor can mean. Pure: no arguments, no streams.
 */

import { regionPlace } from '@variance-authority/help/tools';
import type { ExtremeAnswer, ExtremeRegion, Protection } from '@variance-authority/sense/test-selection';

/** What a survivor can mean, said under every answer. */
const LIMIT = 'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.';

/** How many surviving tests a region's row names. */
const SHOWN = 3;

/** `n` of a noun, singular or plural. */
const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;
const place = (region: ExtremeRegion): string => regionPlace(region.file, region);
const broken = (region: ExtremeRegion): string => `  ${place(region)}  ${region.kind === 'function' ? 'returns nothing' : 'skipped'}`;
const section = (title: string, rows: readonly string[]): string[] => (rows.length === 0 ? [] : [title, ...rows, '']);

/** The answer as text; `cap` is how many breaks one ask runs, named where regions were left untried. */
export function provesText(answer: ExtremeAnswer, cap: number): string {
  const { pastCap } = answer;
  return [
    `${answer.test.file}  ${answer.test.name}`,
    '',
    ...section('Survived, the test passed with the region broken:', answer.survived.map(broken)),
    ...section('Noticed, the test failed with the region broken:', answer.noticed.map(broken)),
    ...section('Not reached, the test passed with the region broken, and its run never entered the region:', answer.notReached.map(broken)),
    ...section('Hung, the test was still running at its deadline with the region broken, and was stopped:', answer.hung.map(broken)),
    ...section('Not judged, the run left no record of how the test ended:', answer.unjudged.map(({ region, reason }) => `  ${place(region)}  ${reason}`)),
    ...section('Not broken:', [
      ...answer.unbroken.map(({ region, reason }) => `  ${place(region)}  ${reason}`),
      ...(pastCap === 0 ? [] : [`  ${pastCap} more ${pastCap === 1 ? 'region the test entered was' : 'regions the test entered were'} not tried: one ask breaks at most ${cap}, fewest other tests first`]),
    ]),
    LIMIT,
    '',
  ].join('\n');
}

/**
 * A source file's answer, one row per region: how many of the tests that
 * entered it noticed its break, and the names of those that did not. `cap` is
 * how many breaks one ask runs, named where regions were left untried.
 */
export function protectionText({ source, tests, left, regions, pastCap, runs, took }: Protection, cap: number): string {
  const rows = regions.map(({ region, verdicts, unbroken }) => {
    if (unbroken !== undefined) return `  ${place(region)}  not broken: ${unbroken}`;
    const all = [...verdicts];
    const noticed = all.filter(([, verdict]) => verdict === 'noticed').length;
    const survivors = all.filter(([, verdict]) => verdict === 'survived').map(([name]) => name);
    const hung = all.filter(([, verdict]) => verdict === 'hung').length;
    const others = all.length - noticed - survivors.length - hung;
    const unsaid = [...(hung === 0 ? [] : [`${hung} hung`]), ...(others === 0 ? [] : [`${others} not reached or not judged`])];
    return `  ${place(region)}  ${region.kind === 'function' ? 'returns nothing' : 'skipped'}  ${noticed}/${all.length} noticed${unsaid.length === 0 ? '' : `, ${unsaid.join(', ')}`}${survivors.length === 0 ? '' : `; survived: ${survivors.slice(0, SHOWN).join('; ')}${survivors.length > SHOWN ? `; and ${survivors.length - SHOWN} more` : ''}`}`;
  });
  return [
    `${source}  ${plural(tests, 'test')}, ${plural(regions.length, 'region')}, ${plural(runs, 'run')} in ${((took.record + took.verify) / 1000).toFixed(1)} s`,
    '',
    ...rows,
    ...(pastCap === 0 ? [] : [`  ${plural(pastCap, 'more region')} not tried: one ask breaks at most ${cap}, fewest other tests first`]),
    ...(left.length === 0 ? [] : ['', 'Tests left out of every row:', ...left.map((why) => `  ${why}`)]),
    '',
    LIMIT,
    '',
  ].join('\n');
}
