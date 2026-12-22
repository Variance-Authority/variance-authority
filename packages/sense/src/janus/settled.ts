// compass: variance-authority.reach
/**
 * The runs of their own that breaks get: at once where they do not collide,
 * and again with nothing beside them where they did. Two runs of one command
 * can take one port or one folder, and then a test is served another run's
 * text, or stops because the place was held. No command says beforehand that
 * it takes one, and runs with nothing broken do not show it, since each serves
 * the same text. The record of a run does: it names the text its test ran over.
 */
import { pool } from '../test-selection/pool.js';

/** What one run of a break says. */
export interface Settled {
  /** Whether some test's end says nothing of the break: a run at once may have caused it. */
  readonly silent: boolean;
  /** Answers for the break with this run. */
  readonly conclude: () => void;
}

/**
 * Settle each break by a run of its own, `width` at once, and each that said
 * nothing beside other runs by one more after them, one at a time. `settle` is
 * told whether its run is `alone`, with no other beside it.
 */
export async function settleEach<Item>(items: readonly Item[], width: number, settle: (item: Item, alone: boolean) => Promise<Settled>): Promise<void> {
  const silent: Item[] = [];
  const atOnce = Math.min(width, items.length);
  await pool(atOnce, items, async (item) => {
    const said = await settle(item, atOnce === 1);
    if (said.silent && atOnce > 1) silent.push(item);
    else said.conclude();
  });
  for (const item of silent) (await settle(item, true)).conclude();
}
