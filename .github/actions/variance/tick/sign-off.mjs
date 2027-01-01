// Which bots may tick the box: the ones `signOff` names in the
// `variance.config.json` at the root of the default branch. That branch and no
// other, so a pull request cannot name the bot that accepts it.

const CONFIG = `query ($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    head: object(expression: "HEAD") { oid }
    config: object(expression: "HEAD:variance.config.json") { ... on Blob { text } }
  }
}`;

// The CLI's own reading of the file, `packages/sense/src/jsonc.ts`, which this
// job has no package to import from.
const STRING_OR_COMMENT = /"(?:[^"\\]|\\.)*"?|(?:\/\/|#)[^\n]*|\/\*[^]*?\*\//gsu;
const STRING_OR_TRAILING_COMMA = /"(?:[^"\\]|\\.)*"?|,\s*,|,(?=\s*[}\]])/gsu;

const jsoncOf = (text) =>
  JSON.parse(
    text
      .replace(/^\uFEFF/u, '')
      .replace(STRING_OR_COMMENT, (one) => (one.startsWith('"') ? one : ' '))
      .replace(STRING_OR_TRAILING_COMMA, (one) => (one === ',' ? ' ' : one)),
  );

/**
 * The bots the default branch names, none where it has no config or no `signOff`.
 *
 * Throws when it cannot tell: a token that sees no commit there, a file that is
 * not JSON and a `signOff` that is no list are not "nobody". The parse error is
 * not passed on, since it quotes the file, and a config may hold a credential.
 */
export async function signOffBots(graphql) {
  const [owner, name] = process.env.GITHUB_REPOSITORY.split('/');
  const unread = (why) => new Error(`could not read \`signOff\` from variance.config.json on the default branch: ${why}`);

  let answered;
  try {
    answered = await graphql(CONFIG, { owner, name });
  } catch (error) {
    throw unread(error.message);
  }
  const { data, errors } = answered;
  if (errors || !data.repository.head) throw unread(`GitHub answered ${JSON.stringify(errors ?? data)}; the job needs \`contents: read\``);
  if (!data.repository.config) return [];

  let config;
  try {
    config = jsoncOf(data.repository.config.text ?? '');
  } catch {
    throw unread('it is not valid JSON');
  }
  const bots = config?.signOff ?? [];
  if (!Array.isArray(bots)) throw unread('it is not a list of names');
  return bots;
}
