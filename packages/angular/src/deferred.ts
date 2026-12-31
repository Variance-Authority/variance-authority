import { angularDebug, authorOf, viewOf, type DeferBlock } from './runtime.js';
import { nameOf } from './provenance.js';
import { overlaysIn } from './overlay.js';
import { entriesOf, treeOf } from './tree.js';

/** Triggers that fire on their own. The rest wait for the visitor or for the application's own condition. */
const UNPROMPTED = /^on (idle|immediate|timer)\b/;

/** The `@defer` blocks of the subject and of the overlays it opened. None where Angular published no debug functions. */
export function deferredIn(root: Element): DeferBlock[] {
  const ng = angularDebug();
  const read = ng?.ɵgetControlFlowBlocks ?? ng?.ɵgetDeferBlocks;
  if (ng === undefined || read === undefined) return [];

  const tree = treeOf(ng);
  const scopes = [root, ...overlaysIn(tree, root)];
  const found = new Map<unknown, DeferBlock>();
  // Angular reads from the view a node belongs to, so a view placed under a node it did not render is asked by itself.
  for (const start of scopes.flatMap((scope) => [scope, ...entriesOf(tree, scope)])) {
    for (const block of read.call(ng, start)) {
      if (block.state !== undefined) found.set(block.rootNodes?.[0] ?? block.hostNode ?? block, block);
    }
  }
  return [...found.values()];
}

/** Whether the block's content is on its way without anybody doing anything. */
export function isLoading({ state, triggers = [], incrementalHydrationState }: DeferBlock): boolean {
  // The server already rendered its content, and only its listeners are still to come.
  if (incrementalHydrationState === 'dehydrated') return false;
  if (state === 'loading') return true;
  return (state === 'initial' || state === 'placeholder') && triggers.some((trigger) => UNPROMPTED.test(trigger));
}

/** A block as the template spells it, with the component whose template holds it. */
export function describeDeferred({ state, triggers = [], rootNodes = [], hostNode }: DeferBlock): string {
  const ng = angularDebug();
  const node = rootNodes[0] ?? hostNode;
  const view = ng === undefined || node === undefined ? undefined : viewOf(ng, node);
  const author = view === undefined ? undefined : authorOf(view);
  return (
    `@defer${triggers.length > 0 ? ` (${triggers.join('; ')})` : ''}` +
    `${author === undefined ? '' : ` written by ${nameOf(author)}`}, in its ${state} state`
  );
}
