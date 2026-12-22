import { replays } from '../../../../tools/tla-replay.js';
import { EXTREME, type Served } from './extreme-policy.js';
import breaks from './served-text.cases.json' with { type: 'json' };

/**
 * What each of two breaks says of one test, after the runs the model plans.
 *
 * @spec TLA+ ../../../../tools/tla-test-plans/evidence/ProvesServedText.tla
 */

/** What the record of a run says ran of the broken region, in the words of `ProvesServedText.tla`. */
const ROWS = {
  own: { own: true, other: false, ran: true, entered: true },
  ran: { own: true, other: false, ran: true, entered: false },
  loaded: { own: true, other: false, ran: false, entered: false },
  other: { own: false, other: true, ran: false, entered: false },
  absent: { own: false, other: false, ran: false, entered: false },
} satisfies Record<string, Served>;

/** What the verdict says of the test, in the model's words. */
const SAID = { proven: 'noticed', noticed: 'noticed', failed: 'noticed', survived: 'survived', notReached: 'not reached', unjudged: 'nothing' } as const;

/** What a run leaves of the test's end, from what the model read of it, such as `own yes`: the row, and whether the test stopped. */
function endOf(reading: string, alone: boolean) {
  if (reading === 'unread') throw new Error('the plan has no such run');
  const [row, stopped] = reading.split(' ');
  return { stopped: stopped === 'unknown' ? undefined : stopped === 'yes', text: ROWS[row as keyof typeof ROWS], alone };
}

replays('two breaks whose runs read $beside at once, and $alone alone', breaks, ({ beside, alone }) => {
  const first = beside.map((reading) => endOf(reading, false));
  const again = first.map((end) => EXTREME.again([end]));
  return { again, said: first.map((end, each) => SAID[EXTREME.verdict(again[each] ? endOf(alone[each]!, true) : end)]) };
});
