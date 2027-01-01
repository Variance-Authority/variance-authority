/**
 * What the default branch holds at `path`, as the GraphQL `fields` ask for it,
 * and `undefined` when it holds nothing there.
 *
 * A query that fails throws, and so does a token that sees no commit there: not
 * knowing is not an absence.
 */
export async function onDefaultBranch(graphql, path, fields) {
  const [owner, name] = process.env.GITHUB_REPOSITORY.split('/');
  const query = `query ($owner: String!, $name: String!, $at: String!) {
  repository(owner: $owner, name: $name) {
    head: object(expression: "HEAD") { oid }
    object(expression: $at) { ${fields} }
  }
}`;
  const { data, errors } = await graphql(query, { owner, name, at: `HEAD:${path}` });
  if (errors || !data.repository.head) throw new Error(`GitHub answered ${JSON.stringify(errors ?? data)}`);
  return data.repository.object ?? undefined;
}
