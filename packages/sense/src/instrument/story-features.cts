// compass: variance-authority.reach.story
/**
 * A story's node-text feature: its name, and the decision a page watch goes
 * by. Its own module, requiring nothing, so the worker's listener, a page's
 * script and the run's config reader share them.
 */

/** A story's page watch names a node by the text its children hold. */
const STORY_NODE_COUNT = 'story.node-count' as const;

/**
 * Whether a page watch names a node by its text: as the run's kind
 * switched it, else not under
 * jsdom 31 or older, which names its version in the user agent. That jsdom
 * rebuilds a child list it handed out on every later insert into the node, so
 * reading the text made a recorded test's inserts quadratic. Self-contained: a
 * page script carries its source.
 */
function nodeTextFor(userAgent: string | undefined, switched: boolean | undefined): boolean {
  const jsdom = /\bjsdom\/(\d+)/.exec(userAgent ?? '');
  return switched ?? (jsdom === null || Number(jsdom[1]) > 31);
}

export = { STORY_NODE_COUNT, nodeTextFor };
