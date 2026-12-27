// compass: variance-authority.report.agent-surface

/** What the source index knows of the names a search looks for, as `variance ask symbol` and `ask uses` answer it. */

import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Help } from '@variance-authority/package/help';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { messageOf } from '../config-values.js';
import type { Known, KnownName, Left } from './hook-decide.js';
import type { Searched } from './hook-search.js';

/** The names looked up, and the checkout they were looked up in, or why none was. `searched` holds each name once. */
export async function knownOf(searched: readonly Searched[] | Left): Promise<Left | Known> {
  if ('why' in searched) return searched;
  const standing = searched.map(({ name, readings }) => ({ name, readings: readings.filter((places) => places.some(stands)) })).filter(({ readings }) => readings.length > 0);
  const roots = new Set(standing.flatMap(({ readings }) => readings.map(rootOf)));
  const [root] = roots;
  if (root === undefined) return { why: 'not on disk' };
  if (roots.size > 1) return { why: 'either of two folders' };

  // Loaded here, as only a search needs it, and every call of the agent starts this program.
  const [{ readWorkspaceForAnswer, snapshotLine, workspaceGeneration }, { sourceIndexPath }] = await Promise.all([import('@variance-authority/help'), import('@variance-authority/sense/source-index')]);
  let help: Help;
  try {
    help = await readWorkspaceForAnswer(root, { index: sourceIndexPath(root), justAnswer: true });
  } catch (error) {
    return { why: 'no index', error: messageOf(error) };
  }

  const names: KnownName[] = [];
  for (const { name, readings } of standing) names.push({ name, readings, ...(await declaredAs(name, help, root)) });
  const at = workspaceGeneration(help);
  return { root, names, ...(at === undefined ? {} : { snapshot: snapshotLine(at, true) }) };
}

/** Where `name` is declared, and when one place declares it and exports it, the files the answer about its uses rests on and that answer's first line. */
async function declaredAs(name: string, help: Help, root: string): Promise<Pick<KnownName, 'declared' | 'used'>> {
  const [{ FoundNothing }, { exportedNamed, symbol, uses, usesPrinted }] = await Promise.all([import('@variance-authority/help'), import('@variance-authority/help/tools')]);
  try {
    const { files = new Map<string, readonly number[]>() } = (await symbol.files?.(help, { name }, { root })) ?? {};
    const declared = [...files].flatMap(([path, lines]) => lines.map((line) => ({ path: join(root, path), at: `${path}:${line}` })));
    if (declared.length !== 1 || exportedNamed(help, name).length === 0) return { declared };
    const asked = { name, limit: 1 };
    const [headline = ''] = (await uses.run(help, asked, { root })).split('\n');
    return { declared, used: { headline, files: [...usesPrinted(help, asked, { root })].map((path) => join(root, path)) } };
  } catch (error) {
    if (error instanceof FoundNothing) return { declared: [] };
    throw error;
  }
}

/** The checkout the first of `places` that stands is in. */
function rootOf(places: readonly string[]): string {
  const place = places.find(stands) as string;
  return repositoryRoot(statSync(place).isDirectory() ? place : dirname(place));
}

function stands(place: string): boolean {
  return statSync(place, { throwIfNoEntry: false }) !== undefined;
}
