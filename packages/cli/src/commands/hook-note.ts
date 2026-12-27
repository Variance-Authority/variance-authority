// compass: variance-authority.report.agent-surface

/**
 * The note a search is given beside its own lines: for each name it looks for
 * that one place declares, what `variance ask uses` and `ask symbol` answer in
 * a line. A name declared in several places gets none, as which of them the
 * search means is not known, and neither does a name that no file searched
 * declares or imports: the word there is another.
 */

import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Help } from '@variance-authority/package/help';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { messageOf } from '../config-values.js';
import type { Left } from './hook-decide.js';
import type { Searched } from './hook-search.js';

/** The most names looked up for one call: each costs about a quarter of a second. */
const MOST_NAMES = 3;

/** What is said beside a search, and the names it is about. */
export interface Noted {
  readonly names: readonly string[];
  readonly note: string;
}

/** The note for a search, or why it gets none. `had` holds the names this agent was already told of. */
export async function noteOf(searched: readonly Searched[], had: ReadonlySet<string>, cwd: string): Promise<Left | Noted> {
  const fresh = searched.filter(({ name }, at) => !had.has(name) && searched.findIndex((one) => one.name === name) === at);
  if (fresh.length === 0) return { why: 'noted before' };
  const root = checkoutOf(fresh.flatMap(({ places }) => places));
  if (root === undefined) return { why: 'not on disk' };

  // Loaded here, as only a search needs it, and every call of the agent starts this program.
  const [{ readWorkspaceForAnswer }, { sourceIndexPath }] = await Promise.all([import('@variance-authority/help'), import('@variance-authority/sense/source-index')]);
  let help: Help;
  try {
    help = await readWorkspaceForAnswer(root, { index: sourceIndexPath(root), justAnswer: true });
  } catch (error) {
    return { why: 'no index', error: messageOf(error) };
  }

  const names: string[] = [];
  const lines: string[] = [];
  for (const one of fresh.slice(0, MOST_NAMES)) {
    const line = await lineAbout(one, help, root);
    if (line === undefined) continue;
    names.push(one.name);
    lines.push(line);
  }
  if (lines.length === 0) return { why: 'not one declaration' };

  const from = root === cwd ? '' : ` Its paths start at ${root}.`;
  const next = `\`variance ask uses --name ${names[0]}\` lists the importers, and \`variance ask symbol --name ${names[0]}\` prints the signature and documentation.`;
  return { names, note: `${lines.join('\n')}\nFrom the source index, which may miss later edits.${from} ${next}` };
}

/** What the index says of `name` in one line, or nothing unless exactly one place declares it and a file searched declares or imports it. */
async function lineAbout({ name, places: searched }: Searched, help: Help, root: string): Promise<string | undefined> {
  const [{ FoundNothing }, { symbol, uses }] = await Promise.all([import('@variance-authority/help'), import('@variance-authority/help/tools')]);
  try {
    const declared = await symbol.files?.(help, { name }, { root });
    const places = [...(declared?.files ?? [])].flatMap(([path, lines]) => lines.map((line) => `${path}:${line}`));
    if (places.length !== 1) return undefined;
    const isSearched = (path: string): boolean => searched.some((place) => `${join(root, path)}/`.startsWith(place.endsWith('/') ? place : `${place}/`));
    if (![...(declared?.files.keys() ?? [])].some(isSearched) && ![...((await uses.files?.(help, { name }, { root }))?.files.keys() ?? [])].some(isSearched)) return undefined;
    const [first = ''] = (await uses.run(help, { name, limit: 1 }, { root })).split('\n');
    return first.includes(places[0] as string) ? first : `${first.replace(/[.:]$/, '')}; it is declared at ${places[0]}.`;
  } catch (error) {
    if (error instanceof FoundNothing) return undefined;
    throw error;
  }
}

/** The checkout holding the first of `places` that is on the disk. */
function checkoutOf(places: readonly string[]): string | undefined {
  for (const place of places) {
    const stands = statSync(place, { throwIfNoEntry: false });
    if (stands !== undefined) return repositoryRoot(stands.isDirectory() ? place : dirname(place));
  }
  return undefined;
}
