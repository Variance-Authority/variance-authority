import { EntrypointsError, parseEntrypoints } from '@variance-authority/sense/test-selection';
import { ConventionsError, declaredTiers, parseConventions, parseSupport, SupportError, parseTiers, parseTypescript, TiersError, TypescriptError, type Tiers } from '@variance-authority/sense';
import { parseViewLenses } from './config-view.js';
import { parseGrowPolicy } from './config-grow.js';
import { OperatorError } from './exit.js';
import { fail, object, type ParseOptions } from './config-values.js';

/**
 * The sections a command reads through `@variance-authority/sense` rather than
 * through this config: `entrypoints`, where each part of the repository starts
 * for `variance coverage --from`; `tiers`, the budgets `variance layers` and a
 * `maxTier` rule place packages against; `typescript`, which `tsconfig`
 * every scan resolves imports under; `conventions`, which frameworks' files
 * and routers' tables the code map reads routes from; and `support`, what a
 * recording does only where a repository asks for it.
 *
 * Their rules live in sense and are carried here rather than written twice.
 * The config holds nothing parsed from them: this only refuses a value the
 * command would refuse later.
 */
export function parseDeclaredAt(root: Record<string, unknown>, options: ParseOptions): void {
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
    // Closed for the same reason, as is `support`.
    if (root['conventions'] !== undefined) parseConventions(object(root['conventions'], 'conventions', ['next', 'react-router', 'tanstack-router'], options), options.source);
    if (root['support'] !== undefined) parseSupport(object(root['support'], 'support', ['jsdom-node-count'], options), options.source);
  } catch (error) {
    if (error instanceof ConventionsError) fail(error.field, error.said, options);
    if (error instanceof SupportError) fail(error.field, error.said, options);
    if (error instanceof EntrypointsError) fail(error.field, error.said, options);
    if (error instanceof TiersError) fail('tiers', error.said, options);
    if (error instanceof TypescriptError) fail(error.field, error.said, options);
    throw error;
  }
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
