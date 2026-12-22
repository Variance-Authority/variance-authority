import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXTREME } from './extreme-policy.js';
import { settleEach } from './settled.js';

/** One reading of a run: whose text its record names, and how its test ended, as `ProvesServedText.tla` exports them. */
type Reading = readonly [row: 'own' | 'other' | 'absent' | 'unread', stopped: 'yes' | 'no' | 'unknown' | 'unread'];

interface Case {
  readonly place: string;
  readonly foreign: boolean;
  readonly truth: readonly string[];
  readonly beside: readonly Reading[];
  readonly alone: readonly Reading[];
  readonly expected: readonly string[];
}

const cases = JSON.parse(readFileSync(new URL('./settled.cases.json', import.meta.url), 'utf8')) as readonly Case[];

/** What the verdict says of the test, in the plan's words. */
const SAID = { proven: 'noticed', noticed: 'noticed', failed: 'noticed', survived: 'survived', notReached: 'not reached', unjudged: 'nothing' } as const;

describe('breaks settled by runs of their own', () => {
  it.each(cases)('answers each break by its own text: place $place, a server up before: $foreign, ends $truth, beside $beside', async ({ beside, alone, expected }) => {
    const ran = [0, 0];
    const answers: string[] = [];
    await settleEach([0, 1], 4, true, async (each) => {
      const [row, stopped] = (ran[each] === 0 ? beside : alone)[each]!;
      ran[each]! += 1;
      const end = { stopped: stopped === 'unknown' ? undefined : stopped === 'yes', entered: row === 'own', over: row === 'own' };
      return { silent: end.stopped === undefined || !end.over, conclude: () => { answers[each] = SAID[EXTREME.verdict(end)]; } };
    });
    expect(answers).toEqual(expected);
    expect(ran).toEqual(alone.map(([row]) => (row === 'unread' ? 1 : 2)));
  });

  it('runs a silent break once where no run alone says anything', async () => {
    const ran: number[] = [];
    const collided = await settleEach([0, 1], 4, false, async (each) => {
      ran.push(each);
      return { silent: true, conclude: () => {} };
    });
    expect([ran, collided]).toEqual([[0, 1], false]);
  });

  it('runs a silent break once where nothing ran beside it', async () => {
    const ran: number[] = [];
    await settleEach([0, 1], 1, true, async (each) => {
      ran.push(each);
      return { silent: true, conclude: () => {} };
    });
    expect(ran).toEqual([0, 1]);
  });

  it('says that runs at once collided only where a break spoke alone', async () => {
    const speaksAt = (time: number) => {
      const ran = new Map<number, number>();
      return settleEach([0, 1], 4, true, async (each) => {
        ran.set(each, (ran.get(each) ?? 0) + 1);
        return { silent: ran.get(each)! < time, conclude: () => {} };
      });
    };
    expect([await speaksAt(1), await speaksAt(2), await speaksAt(3)]).toEqual([false, true, false]);
  });
});
