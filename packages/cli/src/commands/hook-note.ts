// compass: variance-authority.report.agent-surface

/** What the source index knows of the names a search looks for, as `variance ask symbol` and `ask uses` answer it. */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Help } from '@variance-authority/package/help';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { messageOf } from '../config-values.js';
import type { Known, KnownName, Left } from './hook-decide.js';
import type { Searched } from './hook-search.js';

/** The names looked up, and the checkout they were looked up in, or why none was. `searched` holds each name once. */
export async function knownOf(searched: readonly Searched[] | Left): Promise<Left | Known> {
  if ('why' in searched) return searched;
  const roots = new Set(searched.flatMap(({ places }) => places.filter((place) => existsSync(place)).map(rootOf)));
  const [root] = roots;
  if (root === undefined) return { why: 'not on disk' };
  if (roots.size > 1) return { why: 'either of two checkouts' };

  const started = Date.now();
  // Loaded here, as only a search needs it, and every call of the agent starts this program.
  const [{ snapshotLine, workspaceGeneration }, { readSource }] = await Promise.all([import('@variance-authority/help'), import('./ask-source.js')]);
  try {
    const { help } = await readSource(root, { justAnswer: true });
    const names: KnownName[] = [];
    for (const { name } of searched) names.push(await lookedUp(name, help, root, started));
    const at = workspaceGeneration(help);
    return { root, names, ...(at === undefined ? {} : { snapshot: snapshotLine(at, true) }) };
  } catch (error) {
    return { why: 'no index', error: messageOf(error) };
  }
}

/** Where `name` is declared and how many places import it, as `ask symbol` and `ask uses` answer, whether a file that says so changed since, and how to ask them. */
async function lookedUp(name: string, help: Help, root: string, started: number): Promise<KnownName> {
  const [{ FoundNothing, outlived }, { symbol, uses, usesListed }, { spellingOf }, { invocationOf }, { asOneQuestion }] = await Promise.all([import('@variance-authority/help'), import('@variance-authority/help/tools'), import('@variance-authority/mcp/tools'), import('./asking.js'), import('@variance-authority/sense/help-question')]);
  const asker = { ...invocationOf<Help>({ root }), root };
  const { question } = spellingOf(asker);
  const next = `${question(uses, { name })} lists the importers, and ${question(symbol, { name })} prints the signature and documentation.`;
  try {
    // One question, so both answers are read from one index.
    const [found, { headline }] = asOneQuestion(() => [symbol.files?.(help, { name }, asker), usesListed(help, { name, limit: 1 }, asker)] as const);
    const { files = new Map<string, readonly number[]>() } = (await found) ?? {};
    const declared = [...files].flatMap(([path, lines]) => lines.map((line) => `${path}:${line}`));
    // A file moved into place keeps the time it was written, so the line is read as well.
    const gone = [...files].some(([path, lines]) => !spelledAt(join(root, path), lines, name));
    const changed = gone || await outlived(uses.name, help, { name }, asker, started);
    return { name, next, declared, changed, ...(headline === undefined ? {} : { headline }) };
  } catch (error) {
    if (error instanceof FoundNothing) return { name, next, declared: [], changed: false };
    throw error;
  }
}

/** Whether each of `lines` of the file at `path` still spells `name`. */
function spelledAt(path: string, lines: readonly number[], name: string): boolean {
  if (!existsSync(path)) return false;
  const text = readFileSync(path, 'utf8').split('\n');
  return lines.every((line) => text[line - 1]?.includes(name));
}

/** The checkout `place` is in. */
function rootOf(place: string): string {
  return repositoryRoot(statSync(place).isDirectory() ? place : dirname(place));
}
