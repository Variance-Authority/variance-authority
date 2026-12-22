// compass: variance-authority.reach
/**
 * The runs of their own that breaks get: at once where they do not collide,
 * and again with nothing beside them where they did. Two runs of one command
 * can take one port or one folder, and then a test is served another run's
 * text, or stops because the place was held. No command says beforehand that
 * it takes one, and runs with nothing broken do not show it, since each serves
 * the same text. The record of a run does: it names the text its test ran over.
 */

/** What one run of a break says. */
export interface Settled {
  /** Whether a test's end is missing, or was not read over the run's own text: a run at once may have caused it. */
  readonly silent: boolean;
  /** Answers for the break with this run. */
  readonly conclude: () => void;
}

/**
 * Settle each break by a run of its own, `width` at once, and each that said
 * nothing by one more run after them, one at a time. `again` is whether a run
 * alone is known to say anything: a server that was up before the ask serves
 * every run, and no repeat changes that. Returns whether a break said
 * something alone that it did not say beside the others.
 */
export async function settleEach<Item>(items: readonly Item[], width: number, again: boolean, settle: (item: Item) => Promise<Settled>): Promise<boolean> {
  const silent: Item[] = [];
  const pool = Math.min(width, items.length);
  let next = 0;
  // A rolling pool: a slot takes the next break as soon as its run ends, so one break that runs to its deadline holds only its own slot.
  await Promise.all(Array.from({ length: pool }, async () => {
    while (next < items.length) {
      const item = items[next++]!;
      const said = await settle(item);
      if (said.silent && again && pool > 1) silent.push(item);
      else said.conclude();
    }
  }));
  let collided = false;
  for (const item of silent) {
    const said = await settle(item);
    collided ||= !said.silent;
    said.conclude();
  }
  return collided;
}
