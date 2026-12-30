import { EntrypointsError, parseEntrypoints } from '@variance-authority/sense/drift';
import {
  ConventionsError,
  declaredTiers,
  parseConventions,
  parseTiers,
  TiersError,
  type Tiers,
} from '@variance-authority/sense/packages';
import { parseTypescript, TypescriptError } from '@variance-authority/sense/typescript';
import { parseViewLenses } from './config-view.js';
import { parseGrowPolicy } from './config-grow.js';
import { OperatorError } from './exit.js';
import { fail, object, type ParseOptions } from './config-values.js';

/**
 * The sections a command reads through `@variance-authority/sense` rather than
 * through this config: `entrypoints`, where each part of the repository starts
 * for `variance coverage --from`; `tiers`, the budgets `variance layers` and a
 * `maxTier` rule place packages against; `typescript`, which `tsconfig`
 * every scan resolves imports under; and `conventions`, which frameworks' files
 * and routers' tables the code map reads routes from.
 *
 * Their rules live in sense and are carried here rather than written twice.
 * The config holds nothing parsed from them: this only refuses a value the
 * command would refuse later.
 */
export function parseDeclaredAt(root: Record<string, unknown>, options: ParseOptions): void {
  parseDaemon(root['daemon'], options);
  if (root['grow'] !== undefined) parseGrowPolicy(root['grow'], options);
  if (root['view'] !== undefined) parseViewLenses(root['view'], options);
  try {
    if (root['entrypoints'] !== undefined) parseEntrypoints(root['entrypoints'], options.source);
    if (root['tiers'] !== undefined) parseTiers(root['tiers'], options.source);
    // Closed here as well as in sense, so the schema's `typescript` object is
    // held to a list this config writes down.
    if (root['typescript'] !== undefined) {
      parseTypescript(object(root['typescript'], 'typescript', ['tsconfig'], options), options.source);
    }
    // Closed for the same reason.
    if (root['conventions'] !== undefined) parseConventions(object(root['conventions'], 'conventions', ['next', 'react-router', 'tanstack-router'], options), options.source);
  } catch (error) {
    if (error instanceof ConventionsError) fail(error.field, error.said, options);
    if (error instanceof EntrypointsError) fail(error.field, error.said, options);
    if (error instanceof TiersError) fail('tiers', error.said, options);
    if (error instanceof TypescriptError) fail(error.field, error.said, options);
    throw error;
  }
}

/** Whether `variance serve` keeps this checkout's daemon, or undefined when the file does not say. */
export function parseDaemon(value: unknown, options: ParseOptions): boolean | undefined {
  if (value !== undefined && typeof value !== 'boolean') fail('daemon', 'must be true or false', options);
  return value;
}

/** The `tiers` the root config declares, or undefined when it declares none; a value its rules refuse stops the command. */
export function readTiers(root: string): Tiers | undefined {
  try {
    return declaredTiers(root);
  } catch (error) {
    if (error instanceof TiersError) throw new OperatorError(error.message);
    throw error;
  }
}
