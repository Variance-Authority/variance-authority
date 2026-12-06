// compass: variance-authority.reach
/**
 * The words of a `variance proves` answer: what it found under each verdict,
 * and what a survivor can mean. Pure: no arguments, no streams.
 */

import { regionPlace } from '@variance-authority/help/tools';
import type { ExtremeAnswer, ExtremeRegion } from '@variance-authority/sense/test-selection';

/** What a survivor can mean, said under every answer. */
const LIMIT = 'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.';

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
