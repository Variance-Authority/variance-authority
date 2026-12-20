// compass: variance-authority.reach.story
/**
 * The names a run and its workers agree on for the features of a suite's kind:
 * the variable the run hands down, and the features it may switch. Its own
 * module, requiring nothing, so the worker's listener and the run's config
 * reader name them once.
 */

/** The features the run switched, comma-separated, each `name=on` or `name=off`. */
const FEATURES_VARIABLE = 'VARIANCE_AUTHORITY_FEATURES';

/** A story's page watch names a node by the text its children hold. */
const STORY_NODE_COUNT = 'story.node-count' as const;

/** Whether a `VARIANCE_AUTHORITY_FEATURES` value switches `story.node-count` on, off, or leaves it to its default. */
function nodeCount(value: string | undefined): boolean | undefined {
  const set = (value ?? '').split(',').find((one) => one === `${STORY_NODE_COUNT}=on` || one === `${STORY_NODE_COUNT}=off`);
  return set === undefined ? undefined : set.endsWith('=on');
}

/**
 * Whether a page watch names a node by its text: as switched, else not under
 * jsdom 31 or older, which names its version in the user agent. That jsdom
 * rebuilds a child list it handed out on every later insert into the node, so
 * reading the text made a recorded test's inserts quadratic. Self-contained: a
 * page script carries its source.
 */
function nodeTextFor(userAgent: string | undefined, switched: boolean | undefined): boolean {
  const jsdom = /\bjsdom\/(\d+)/.exec(userAgent ?? '');
  return switched ?? (jsdom === null || Number(jsdom[1]) > 31);
}

export = { FEATURES_VARIABLE, STORY_NODE_COUNT, nodeCount, nodeTextFor };
