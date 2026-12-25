/**
 * GitHub, asked through `gh`, for the tools CI runs from a sparse checkout.
 */

import { execFileSync } from 'node:child_process';

/** `gh` fills `{owner}` and `{repo}` from the checkout's remote; CI's sparse checkout names the repository in the environment. */
const repository = () => (process.env.GITHUB_REPOSITORY ?? '{owner}/{repo}').split('/');

/** One GraphQL query against the repository, its `owner` and `name` filled in. */
export const graphql = (query, variables, ...flags) => {
  const [owner, name] = repository();
  const fields = Object.entries({ owner, name, ...variables }).flatMap(([key, value]) => ['-F', `${key}=${value}`]);
  const out = execFileSync('gh', ['api', 'graphql', ...flags, '-f', `query=${query}`, ...fields], { encoding: 'utf8', maxBuffer: 2 ** 28 });
  return JSON.parse(out);
};

/** A query rooted at the repository, answered by that root. */
export const graph = (query, variables) => graphql(query, variables).data.repository;

/** Every page of a REST list. */
export const everyPage = (path) =>
  JSON.parse(execFileSync('gh', ['api', '--paginate', '--slurp', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })).flat();

/** When the label last went on an issue or a pull request, from its timeline's labelled events. */
export const labelledAt = (item, label) => item.timelineItems.nodes.filter((event) => event.label?.name === label).at(-1)?.createdAt;
