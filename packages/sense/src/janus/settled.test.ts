import { describe, expect, it } from 'vitest';
import { replaying } from '../../../../tools/tla-plan-replaying.js';
import { EXTREME, overOwnText, saysNothing, type Served } from './extreme-policy.js';
import plan from './settled.cases.json' with { type: 'json' };
import { settleEach } from './settled.js';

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

describe('breaks settled by runs of their own', () => {
  it.each(cases)('says $expected of two breaks whose runs read $beside at once, and $alone alone', async (exported) => {
    const { beside, alone, expected } = replaying(exported);
    const ran = [0, 0];
    const answers: string[] = [];
    await settleEach([0, 1], 4, async (each, isAlone) => {
      const reading = (ran[each] === 0 ? beside : alone)[each]!;
      if (reading[0] === 'unread') throw new Error(`the plan has no run ${ran[each]! + 1} of break ${each}`);
      ran[each]! += 1;
      const served = ROWS[reading[0]];
      const stopped = reading[1] === 'unknown' ? undefined : reading[1] === 'yes';
      const end = { stopped, over: overOwnText(served, stopped, isAlone) };
      return { silent: saysNothing(end), conclude: () => { answers[each] = SAID[EXTREME.verdict(end)]; } };
    });
    expect(answers).toEqual(expected);
    expect(ran).toEqual(alone.map(([row]) => (row === 'unread' ? 1 : 2)));
  });

  it('runs a silent break once where nothing ran beside it, and says so', async () => {
    const ran: (readonly [number, boolean])[] = [];
    await settleEach([0, 1], 1, async (each, alone) => {
      ran.push([each, alone]);
      return { silent: true, conclude: () => {} };
    });
    expect(ran).toEqual([[0, true], [1, true]]);
  });
});
