// compass: variance-authority.reach
import type { StdioOptions } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { CACHE_VARIABLE } from '../test-selection/cache-layers.js';
import { UNCHECKED_VARIABLE } from '../test-selection/unchecked-run.js';
import type { Stop } from './extreme-policy.js';
import { servedRun } from './serve-base.js';

/** A text the type checker reads: TypeScript's, whose checker a runner may run before the file does, as ts-jest and ts-node do. */
const TYPED = /\.[cm]?tsx?$/u;

/** A `@ts-check` directive: a `//` comment whose first word it is. */
const CHECK = /^(\s*\/\/\s*)@ts-check\b/gmu;

/** Where a test stopped, as a run read it, at the line the checkout holds. */
export type Placed = (stop: Stop | undefined) => Stop | undefined;

/**
 * `text`, served at `path` for a run, as no type checker judges it, and the
 * line it gained, if it gained one. A break is a change to what runs, and a
 * text that does not type-check runs all the same, while a runner that checks
 * it, as ts-jest does with its diagnostics on, fails the whole test file before
 * a case runs. The helpers a break adds are untyped, and an emptied body leaves
 * a value unreturned or a parameter unread, so the text is not typed but taken
 * out of the check.
 *
 * TypeScript reads the pragma only from a `//` comment of its own in front of
 * the code, after a hashbang, so it takes a line: every line after it is one
 * further down, as {@link placedBy} reads back.
 */
export function unchecked(path: string, text: string): { readonly text: string; readonly gained?: number } {
  if (!TYPED.test(path)) return { text };
  const head = text.startsWith('#!') ? text.indexOf('\n') + 1 : 0;
  // A hashbang alone holds nothing to check.
  if (text.startsWith('#!') && head === 0) return { text };
  // TypeScript keeps the last check directive it reads, so a `@ts-check` the text holds would win over the pragma; it becomes the pragma in place, moving no line.
  const rest = text.slice(head).replace(CHECK, '$1@ts-nocheck');
  return { text: `${text.slice(0, head)}// @ts-nocheck\n${rest}`, gained: head === 0 ? 1 : 2 };
}

/** Where a test stopped, at the line the checkout holds: a frame below the line a served text `gained`, by its path from the root, is moved back over it. */
export function placedBy(gained: ReadonlyMap<string, number>): Placed {
  return (stop) => {
    if (stop === undefined || stop === 'timedOut' || gained.size === 0) return stop;
    const split = stop.at.lastIndexOf(':');
    const at = gained.get(stop.at.slice(0, split));
    const line = Number(stop.at.slice(split + 1));
    return at === undefined || !(line > at) ? stop : { at: `${stop.at.slice(0, split)}:${line - 1}` };
  };
}

/**
 * Each run records into a cache of its own under `scratch`, so what a run's
 * record says is that run's: no break folds into the checkout's record or into
 * another run's. What a run prints goes nowhere: the verdicts are read from
 * the record, and every run passed through would print the runner's whole
 * output again. Every text is served {@link unchecked}, and the variable
 * leaves the files that import it out of ts-jest's check too; `placed` reads a
 * stop the run's record names at the line the checkout holds.
 */
export function runIn(scratch: string, command: readonly [string, ...string[]], cwd: string, root: string) {
  const stdio: StdioOptions = 'ignore';
  return async (files: Readonly<Record<string, string>>, deadline: number, extra: { readonly env?: Readonly<Record<string, string>>; readonly preload?: string; readonly signal?: AbortSignal; readonly cacheEnv?: (cache: string) => Readonly<Record<string, string>> } = {}) => {
    const cache = await mkdtemp(join(scratch, 'run-'));
    const supervision = { stdio, deadline, ...(extra.signal === undefined ? {} : { signal: extra.signal }) };
    const gained = new Map<string, number>();
    const texts = Object.fromEntries(Object.entries(files).map(([path, text]) => {
      const one = unchecked(path, text);
      if (one.gained !== undefined) gained.set(relative(root, path).replaceAll('\\', '/'), one.gained);
      return [path, one.text];
    }));
    const served = await servedRun(texts, new Set(), command, cwd, { env: { ...extra.env, ...extra.cacheEnv?.(cache), [CACHE_VARIABLE]: cache, [UNCHECKED_VARIABLE]: '1' }, ...(extra.preload === undefined ? {} : { preload: extra.preload }), supervision });
    return { served, cache, placed: placedBy(gained) };
  };
}
