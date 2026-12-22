// compass: variance-authority.reach
/**
 * The runs of their own that breaks get: at once where they do not collide,
 * and again with nothing beside them where they did. Two runs of one command
 * can take one port or one folder, and then a test is served another run's
 * text, or stops because the place was held. No command says beforehand that
 * it takes one, and runs with nothing broken do not show it, since each serves
 * the same text. The record of a run does: it names the text its test ran over.
 */

/** Whose text of the broken files a run's record says a test ran over. */
export interface Served {
  /** The record holds the broken file by the run's own text. */
  readonly own: boolean;
  /** It holds a broken file by another text, as one a page loaded from another run's server. */
  readonly other: boolean;
  /** The broken region ran in the run's own text, by any test of the file or as it loaded. */
  readonly ran: boolean;
  /** The test itself entered the broken region there. */
  readonly entered: boolean;
  /** The test itself entered some region of the file there. */
  readonly touched: boolean;
}

/**
 * Whether a test's end is about its own run's text. One that stopped is, once
 * the broken region ran there: else its port was held, or another run's text
 * stopped it. One that passed is, once it entered the region. One that passed
 * and entered only other code of the file may have been answered by the server
 * of a run beside it, so it counts only from a run `alone`. One that entered
 * nothing of the file never is: its own server may have answered nobody.
 */
export function overOwnText({ own, other, ran, entered, touched }: Served, stopped: boolean | undefined, alone: boolean): boolean {
  if (!own || other) return false;
  return entered || (stopped === true ? ran : alone && touched);
}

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
  const pool = Math.min(width, items.length);
  let next = 0;
  // A rolling pool: a slot takes the next break as soon as its run ends, so one break that runs to its deadline holds only its own slot.
  await Promise.all(Array.from({ length: pool }, async () => {
    while (next < items.length) {
      const item = items[next++]!;
      const said = await settle(item, pool === 1);
      if (said.silent && pool > 1) silent.push(item);
      else said.conclude();
    }
  }));
  for (const item of silent) (await settle(item, true)).conclude();
}
