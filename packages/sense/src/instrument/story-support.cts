// compass: variance-authority.reach.story
/**
 * The names a run and its workers agree on for `support`: the variable the run
 * hands down, and what it may turn on. Its own module, requiring nothing, so the
 * worker's listener and the run's config reader name them once.
 */

/** Names what the run supports, comma-separated. */
const SUPPORT_VARIABLE = 'VARIANCE_AUTHORITY_SUPPORT';

/** A story's page watch names a node by its text under jsdom too. */
const JSDOM_NODE_COUNT = 'jsdom-node-count' as const;

/** Whether `environment` turns `name` on. */
function supported(name: string, environment: Readonly<Record<string, string | undefined>>): boolean {
  return (environment[SUPPORT_VARIABLE] ?? '').split(',').includes(name);
}

export = { JSDOM_NODE_COUNT, SUPPORT_VARIABLE, supported };
