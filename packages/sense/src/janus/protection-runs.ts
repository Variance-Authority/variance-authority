// compass: variance-authority.reach
import type { StdioOptions } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { CACHE_VARIABLE } from '../test-selection/cache-layers.js';
import { servedRun } from './serve-base.js';

/**
 * Each run records into a cache of its own under `scratch`, so what a run's
 * record says is that run's: no break folds into the checkout's record or into
 * another run's. What a run prints goes nowhere: the verdicts are read from
 * the record, and every run passed through would print the runner's whole
 * output again.
 */
export function runIn(scratch: string, command: readonly [string, ...string[]], cwd: string) {
  const stdio: StdioOptions = 'ignore';
  return async (files: Readonly<Record<string, string>>, deadline: number, extra: { readonly env?: Readonly<Record<string, string>>; readonly preload?: string; readonly signal?: AbortSignal; readonly cacheEnv?: (cache: string) => Readonly<Record<string, string>> } = {}) => {
    const cache = await mkdtemp(join(scratch, 'run-'));
    const supervision = { stdio, deadline, ...(extra.signal === undefined ? {} : { signal: extra.signal }) };
    const served = await servedRun(files, new Set(), command, cwd, { env: { ...extra.env, ...extra.cacheEnv?.(cache), [CACHE_VARIABLE]: cache }, ...(extra.preload === undefined ? {} : { preload: extra.preload }), supervision });
    return { served, cache };
  };
}
