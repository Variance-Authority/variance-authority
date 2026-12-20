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

/** Whether `environment` switches `name` on, off, or leaves it to its default. */
function switched(name: string, environment: Readonly<Record<string, string | undefined>>): boolean | undefined {
  for (const one of (environment[FEATURES_VARIABLE] ?? '').split(',')) {
    if (one === `${name}=on`) return true;
    if (one === `${name}=off`) return false;
  }
  return undefined;
}

export = { FEATURES_VARIABLE, STORY_NODE_COUNT, switched };
