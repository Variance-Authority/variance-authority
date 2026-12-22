import { describe, expect, it } from 'vitest';
import { replaying } from '../../../../tools/tla-plan-replaying.js';
import { EXTREME, type Served } from './extreme-policy.js';
import plan from './served-text.cases.json' with { type: 'json' };

/** What the record of a run says ran of the broken region, in the words of `ProvesServedText.tla`. */
const ROWS = {
  own: { own: true, other: false, ran: true, entered: true },
  ran: { own: true, other: false, ran: true, entered: false },
  loaded: { own: true, other: false, ran: false, entered: false },
  other: { own: false, other: true, ran: false, entered: false },
  absent: { own: false, other: false, ran: false, entered: false },
} satisfies Record<string, Served>;

/** One reading of a run, as the plan exports it; `unread` is a run there was not. */
type Reading = readonly [row: keyof typeof ROWS, stopped: 'yes' | 'no' | 'unknown'] | readonly ['unread', 'unread'];

interface Case {
  readonly beside: readonly Reading[];
  readonly alone: readonly Reading[];
  readonly expected: readonly string[];
}

const cases = plan as unknown as readonly Case[];

/** What the verdict says of the test, in the plan's words. */
const SAID = { proven: 'noticed', noticed: 'noticed', failed: 'noticed', survived: 'survived', notReached: 'not reached', unjudged: 'nothing' } as const;

/** What a run the plan read as `reading` leaves of the test's end. */
function endOf([row, stopped]: Reading, alone: boolean) {
  if (row === 'unread') throw new Error('the plan has no such run');
  return { stopped: stopped === 'unknown' ? undefined : stopped === 'yes', text: ROWS[row], alone };
}

describe('what a run says of its break', () => {
  it.each(cases)('says $expected of two breaks whose runs read $beside at once, and $alone alone', (exported) => {
    const { beside, alone, expected } = replaying(exported);
    const answers = beside.map((reading, each) => {
      const first = endOf(reading, false);
      const again = EXTREME.again([first]);
      // The plan has a second run exactly where the first said nothing.
      expect(again).toBe(alone[each]![0] !== 'unread');
      return SAID[EXTREME.verdict(again ? endOf(alone[each]!, true) : first)];
    });
    expect(answers).toEqual(expected);
  });

  it('sends a break again when none of its tests says anything, and never after a run alone', () => {
    const judged = { stopped: true, text: ROWS.own };
    const silent = { stopped: true, text: ROWS.other };

    expect(EXTREME.again([judged, judged])).toBe(false);
    expect(EXTREME.again([judged, silent])).toBe(false);
    expect(EXTREME.again([silent, silent])).toBe(true);
    // Every test hung, and a hang is an answer.
    expect(EXTREME.again([])).toBe(false);
    expect(EXTREME.again([{ ...silent, alone: true }])).toBe(false);
  });
});
