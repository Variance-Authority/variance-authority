import { onDefaultBranch } from './default-branch.mjs';
import { blankedJsonc } from './jsonc-blanked.mjs';

/**
 * The bots `signOff` names in the `variance.config.json` at the root of the
 * default branch, none where it has no config or no `signOff`. That branch and
 * no other, so a pull request cannot name the bot that accepts it.
 *
 * Throws when it cannot tell: a file that is not JSON and a `signOff` that is no
 * list are not "nobody". The parse error is not passed on, since it quotes the
 * file, and a config may hold a credential.
 */
export async function signOffBots(graphql) {
  const unread = (why) => new Error(`could not read \`signOff\` from variance.config.json on the default branch: ${why}`);

  const file = await onDefaultBranch(graphql, 'variance.config.json', '... on Blob { text }').catch((error) => {
    throw unread(`${error.message}; in a private repository the job needs \`contents: read\``);
  });
  if (!file) return [];

  let config;
  try {
    config = JSON.parse(blankedJsonc(file.text ?? ''));
  } catch {
    throw unread('it is not valid JSON');
  }
  const bots = config?.signOff;
  if (bots === undefined) return [];
  if (!Array.isArray(bots)) throw unread('it is not a list of names');
  return bots;
}
