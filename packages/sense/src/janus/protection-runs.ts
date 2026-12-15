// compass: variance-authority.reach
import type { StdioOptions } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { CACHE_VARIABLE } from '../test-selection/cache-layers.js';
import type { Stop } from './extreme-policy.js';
import { servedRun } from './serve-base.js';

/** A text the type checker reads: TypeScript's, whose checker a runner may run before the file does, as ts-jest and ts-node do. */
const TYPED = /\.[cm]?tsx?$/u;

/** The line a typed text served for a run gains: the line after its hashbang, or its first. */
function uncheckedAt(path: string, text: string): number | undefined {
  if (!TYPED.test(path)) return undefined;
  return text.startsWith('#!') ? 2 : 1;
}

/**
 * `text`, served at `path` for a run, as no type checker judges it. A break is
 * a change to what runs, and a text that does not type-check runs all the
 * same, while a runner that checks it, as ts-jest does with its diagnostics
 * on, fails the whole test file before a case runs. The helpers a break adds
 * are untyped, and an emptied body leaves a value unreturned or a parameter
 * unread, so the text is not typed but taken out of the check.
 *
 * TypeScript reads the pragma only from a `//` comment of its own in front of
 * the code, so it takes a line: every line after it is one further down, as
 * {@link placedIn} reads back.
 */
export function unchecked(path: string, text: string): string {
  const at = uncheckedAt(path, text);
  if (at === undefined) return text;
  const head = at === 1 ? 0 : text.indexOf('\n') + 1;
  // A hashbang alone holds nothing to check.
  if (at !== 1 && head === 0) return text;
  return `${text.slice(0, head)}// @ts-nocheck\n${text.slice(head)}`;
}

/**
 * Where a test stopped in a run that was served `files`, at the line the
 * checkout holds: a frame below the line {@link unchecked} gave a served text
 * is moved back over it.
 */
export function placedIn(files: Readonly<Record<string, string>>, root: string): (stop: Stop | undefined) => Stop | undefined {
  const gained = new Map<string, number>();
  for (const [path, text] of Object.entries(files)) {
    const at = uncheckedAt(path, text);
    if (at !== undefined) gained.set(relative(root, path).replaceAll('\\', '/'), at);
  }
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
 * output again. Every text is served {@link unchecked}.
 */
export function runIn(scratch: string, command: readonly [string, ...string[]], cwd: string) {
  const stdio: StdioOptions = 'ignore';
  return async (files: Readonly<Record<string, string>>, deadline: number, extra: { readonly env?: Readonly<Record<string, string>>; readonly preload?: string; readonly signal?: AbortSignal; readonly cacheEnv?: (cache: string) => Readonly<Record<string, string>> } = {}) => {
    const cache = await mkdtemp(join(scratch, 'run-'));
    const supervision = { stdio, deadline, ...(extra.signal === undefined ? {} : { signal: extra.signal }) };
    const served = await servedRun(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, unchecked(path, text)])), new Set(), command, cwd, { env: { ...extra.env, ...extra.cacheEnv?.(cache), [CACHE_VARIABLE]: cache }, ...(extra.preload === undefined ? {} : { preload: extra.preload }), supervision });
    return { served, cache };
  };
}
