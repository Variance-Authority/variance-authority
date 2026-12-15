/**
 * The key everything variance leaves on a test task's `meta` goes under,
 * whichever runner ran it: a page's journal on its file's, and on a case's its
 * tape and how many assertions each of its tries ran.
 *
 * Named for the package rather than for the job, because `meta` is one
 * namespace shared with the project's own tests and every other reporter's.
 */
export const META_KEY = 'varianceAuthority';
