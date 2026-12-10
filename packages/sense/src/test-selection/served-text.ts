/**
 * The text a `variance janus` run serves for a file, read from the run's
 * preload where this process has one. A build that reads source below Node,
 * as Rspack and Rolldown do, compiles the file on disk unless the recording's
 * own loader or plugin hands it this text.
 */

import { readFileSync } from 'node:fs';
import { cleanId } from './instrumented-modules.js';

interface Handover {
  readonly text: (file: string) => string | undefined;
  readonly peek: (file: string) => string | undefined;
  readonly found: (file: string) => void;
}

const handover = (): Handover | undefined => (globalThis as Record<symbol, Handover | undefined>)[Symbol.for('variance-authority.janus.served')];

/** The served text of `file` for a build to compile, noted as read; undefined where no run serves it one. */
export function servedText(file: string): string | undefined {
  return handover()?.text(file);
}

/** The served text of `file` for a reader that only compares it, not noted as read; undefined where no run serves it one. */
export function peekedText(file: string): string | undefined {
  return handover()?.peek(file);
}

/** The text of `file` for a comparison: the served one where a run serves it, else the disk's. */
export function comparedText(file: string): string {
  return peekedText(file) ?? readFileSync(file, 'utf8');
}

/** Tell the run of a module a build that reads below Node resolved, of any kind: it throws, naming the file, for one the checkout added. */
function refuseAdded(file: string): void {
  handover()?.found(file);
}

/** The part of Rsbuild's plugin API the plugin below reads: the Rspack configuration, with its plugins. */
interface RspackConfiguring {
  readonly modifyRspackConfig: (modify: (config: { plugins?: unknown[] }) => void) => void;
}

/** The part of Rspack's compiler it taps: what each module resolved to, of any kind. */
interface ResolvingCompiler {
  readonly hooks: { readonly normalModuleFactory: { readonly tap: (name: string, handler: (factory: { readonly hooks: { readonly afterResolve: { readonly tap: (name: string, handler: (data: { readonly createData?: { readonly resource?: string } }) => void) => void } } }) => void) => void } };
}

const FOUND = 'variance-authority:janus-found';

/**
 * Tells a `variance janus` run of every module Rspack resolved below Node, so a file the checkout added is refused by
 * name whatever loads it: a JSON file, an asset or a context's member never reaches the selection loader.
 */
export const refuseAddedFound = {
  name: FOUND,
  setup: (api: RspackConfiguring) => api.modifyRspackConfig((config) => {
    config.plugins = [...(config.plugins ?? []), { apply: (compiler: ResolvingCompiler) => compiler.hooks.normalModuleFactory.tap(FOUND, (factory) => factory.hooks.afterResolve.tap(FOUND, ({ createData }) => {
      if (createData?.resource !== undefined) refuseAdded(cleanId(createData.resource));
    })) }];
  }),
};
