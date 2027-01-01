/**
 * The half of config handling that touches a disk.
 *
 * Split from [`config.ts`](./config.ts) so the rules stay reachable with nothing
 * installed and nothing mounted: `parseConfig` is handed an object, and every
 * rule it applies is testable that way. What is left here is the read and the
 * parse, which are the only two steps that can fail before a rule ever runs.
 */

import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { beforeOf, declaredSuites } from '@variance-authority/sense/suites';
import { cacheRootFor, repositoryRoot } from '@variance-authority/sense/cache-root';
import { CACHE_CONFIG, jsoncOf, rootConfig } from '@variance-authority/sense/record-location';
import { ConfigError } from './config-error.js';
import { messageOf, optionalFlag, strings, type ParseOptions } from './config-values.js';
import { OperatorError } from './exit.js';
import { said } from './here.js';
import { parseConfig, parseOptionalSettings, type Config } from './config.js';
import { knownSettings, RENDER_SETTINGS } from './config-settings.js';
import { checkCarriers } from './config-placement.js';

/**
 * Read and validate a config file.
 *
 * A missing file is an operator error with the path in it, not a fallback to
 * defaults. Running with a config that was never read is how a CI job ends up
 * observing nothing and reporting success.
 */
export async function loadConfig(path: string): Promise<Config> {
  return configOf(await readConfig(path), path);
}

function configOf({ value, source, baseDir }: ConfigText, path: string): Config {
  const config = parseConfig(value, { source, baseDir });
  const { cacheRoot, atRoot, suites } = rootAnswers(value as Record<string, unknown>, config.cacheRoot, { source, baseDir }, basename(path));
  // Inherited like the suites: what every suite rests on is declared once, at the
  // root, and a member config runs those suites. `beforeOf` answers empty only
  // for a root that declares none, since a declared list is never empty.
  const before = atRoot ? config.before : beforeOf(baseDir, undefined);
  return {
    ...config,
    cacheRoot,
    ...(suites === undefined ? {} : { suites }),
    ...(before === undefined || before.length === 0 ? {} : { before }),
  };
}

/**
 * What a file that renders nothing answers, or `undefined` for a file that
 * renders, or tries to: {@link loadConfig} is the one that answers those.
 *
 * For the commands that have an answer without a render, such as a suite's
 * record; {@link findConfig} is for those that also answer with no file. What the file
 * does name is held to every rule it would meet beside the render settings: a typo
 * in `subjects` must not turn a file that renders into one that quietly does not.
 */
export async function loadRenderless(path: string): Promise<Pick<Config, 'cacheRoot'> | undefined> {
  return renderlessOf(await readConfig(path), path);
}

function renderlessOf({ value, source, baseDir }: ConfigText, path: string): Pick<Config, 'cacheRoot'> | undefined {
  const options = { source, baseDir };
  const settings = knownSettings(value, options);
  if (RENDER_SETTINGS.some((key) => key in settings)) return undefined;
  const { cacheRoot: named } = parseOptionalSettings(settings, options);
  return { cacheRoot: rootAnswers(settings, named, options, basename(path)).cacheRoot };
}

/** What a command that also answers with no config was given to work from. */
export interface ConfigFound extends Pick<Config, 'cacheRoot'> {
  /** The file read, or `undefined` where there is none. */
  readonly file: string | undefined;
  /** What that file holds, as it is written. */
  readonly settings: Readonly<Record<string, unknown>>;
  /** Of a file that renders. */
  readonly config?: Config;
}

/** The config at `path`. A file that is not there is refused when somebody named it, and is no config when nobody did. */
export async function findConfig(path: string, named: boolean): Promise<ConfigFound> {
  if (!named && !existsSync(path)) return { file: undefined, settings: {}, cacheRoot: cacheRootFor(dirname(path)) };
  const read = await readConfig(path);
  const renderless = renderlessOf(read, path);
  const settings = read.value as Record<string, unknown>;
  return renderless === undefined ? { file: path, settings, config: configOf(read, path) } : { ...renderless, file: path, settings };
}

/** The `daemon` that the config `root` states, or `undefined` where it says nothing. Refuses a value that is neither true nor false. */
export function daemonIn(root: ReturnType<typeof rootConfig>): boolean | undefined {
  return root === undefined ? undefined : optionalFlag(root.value['daemon'], 'daemon', { source: said(root.file), baseDir: dirname(root.file) });
}

/** The settings only the file at the repository root may hold, and how a refusal of one elsewhere ends. */
export const ROOT_ONLY = {
  suites: 'where every test runner looks for it; this file is not that one, so declare them there',
  before: 'where `variance select` looks for it; this file is not that one, so declare it there',
  entrypoints: 'where `variance coverage --from` looks for it; this file is not that one, so declare them there',
  view: 'where the live Map looks for it',
  tiers: 'where `variance layers` and every `maxTier` rule look for it; this file is not that one, so declare them there',
  typescript: 'where every scan looks for it; this file is not that one, so declare it there',
  conventions: 'where `variance ask orient --roles` looks for it; this file is not that one, so set it there',
  daemon: 'so that every folder of the repository has one answer; this file is not that one, so set it there',
  signOff: 'where a tick looks for it; this file is not that one, so declare it there',
} as const;

/**
 * What only the repository root answers, and the refusal of a file that answers
 * it anyway. Asked of every file, rendering or not: where a setting may stand does
 * not depend on what else the file names.
 */
function rootAnswers(
  settings: Record<string, unknown>,
  named: string | undefined,
  options: ParseOptions,
  name: string,
): { cacheRoot: string; atRoot: boolean; suites: ReturnType<typeof declaredSuites> } {
  const { source, baseDir } = options;
  // The test runners find the cache from the repository alone, so a
  // `cacheRoot` in any other file would be a second answer only this command
  // reads: the recording would go one place and the question another.
  const cacheRoot = cacheRootFor(baseDir);
  if (named !== undefined && named !== cacheRoot) {
    throw new ConfigError(
      source,
      'cacheRoot',
      'is read from the variance.config.json at the repository root, where every test runner ' +
        'looks for it; this file is not that one, so set it there',
    );
  }
  // The same rule, compared by file rather than by value: two files declaring
  // the same suites today are two places to change tomorrow. A second file in the
  // root's own folder is refused too: every reader opens the one name.
  const atRoot = name === CACHE_CONFIG && realpathSync(baseDir) === realpathSync(repositoryRoot(baseDir));
  for (const [key, why] of Object.entries(ROOT_ONLY)) {
    if (settings[key] !== undefined && !atRoot) {
      throw new ConfigError(source, key, `is read from the variance.config.json at the repository root, ${why}`);
    }
  }
  const suites = declaredSuites(baseDir);
  // Again once the root's suites are in, against the file they came from: a
  // suite carries to the root's `share`, which `share --suite` and `select` read
  // back, so a member file is held to its root's section and never its own.
  const root = rootConfig(baseDir);
  if (suites !== undefined && root !== undefined) {
    checkCarriers(
      { share: root.value['share'], reportCarry: undefined, suites },
      { source: said(root.file), baseDir: dirname(root.file) },
    );
  }
  daemonIn(root); // Refused here too, whichever command reads the file.
  if (root?.value['signOff'] !== undefined) { // Nothing here uses the list: the tick reads it.
    strings(root.value['signOff'], 'signOff', { source: said(root.file), baseDir: dirname(root.file) });
  }
  return { cacheRoot, atRoot, suites };
}

/** The file as JSON, with what a refusal of it says and what its paths resolve against. */
interface ConfigText {
  readonly value: unknown;
  readonly source: string;
  readonly baseDir: string;
}

async function readConfig(path: string): Promise<ConfigText> {
  // The path is held absolute and said from here: one spelling can only ever mean
  // one file, and the other is the one the reader typed and can type again.
  const source = said(path);
  let text: string;

  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    // A file that is not there is said once. The system's own message repeats the
    // path in full, which on an installed consumer is a second line about
    // somebody's home directory and nothing about what to do.
    const because = missing(error) ? 'no such file' : messageOf(error);
    throw new OperatorError(`cannot read the config file ${source}: ${because}`, { cause: error });
  }

  return { value: jsoncOf(source, text), source, baseDir: dirname(resolve(path)) };
}

/** Whether a failed read is the file simply not being there. */
function missing(error: unknown): boolean {
  return (error as { code?: string } | undefined)?.code === 'ENOENT';
}
