import { angularDebug, authorOf, viewOf, type DeferBlock } from './runtime.js';
import { nameOf } from './provenance.js';
import { holdingOf } from './overlay.js';
import { anchorsUnder, treeOf } from './tree.js';

/** Triggers that fire on their own. The rest wait for the visitor or for the application's own condition. */
const UNPROMPTED = /^on (idle|immediate|timer)\b/;

/** The `@defer` blocks of the subject and of the overlays it opened. None where Angular published no debug functions. */
export function deferredIn(root: Element): DeferBlock[] {
  const ng = angularDebug();
  const read = ng?.ɵgetControlFlowBlocks ?? ng?.ɵgetDeferBlocks;
  if (ng === undefined || read === undefined) return [];

  // A block is answered for a node that contains its anchor. An overlay's outermost node does not, nor does
  // anything outside a shadow root, so each anchor is asked for itself.
  const holds = holdingOf(treeOf(ng), root);
  return anchorsUnder(root.ownerDocument)
    .filter(holds)
    .flatMap((anchor) => read.call(ng, anchor).filter(({ state }) => state !== undefined));
}

/** Whether the block's content is on its way without anybody doing anything. */
export function isLoading({ state, triggers = [], incrementalHydrationState }: DeferBlock): boolean {
  // The server already rendered its content, and only its listeners are still to come.
  if (incrementalHydrationState === 'dehydrated') return false;
  if (state === 'loading') return true;
  return (state === 'initial' || state === 'placeholder') && triggers.some((trigger) => UNPROMPTED.test(trigger));
}

/**
 * Whether Angular opens the block by comparing `Date`, as it does for a timer
 * and for a `minimum`. Under a `Date` that is held still it never opens.
 */
function isTimed({ triggers = [], loadingBlock, placeholderBlock }: DeferBlock): boolean {
  return (
    triggers.some((trigger) => trigger.startsWith('on timer')) ||
    (loadingBlock?.minimumTime ?? placeholderBlock?.minimumTime ?? null) !== null
  );
}

/** A block as the template spells it, with the component whose template holds it. */
export function describeDeferred(block: DeferBlock): string {
  const { state, triggers = [], rootNodes = [], hostNode } = block;
  const ng = angularDebug();
  const node = rootNodes[0] ?? hostNode;
  const author = ng === undefined || node === undefined ? undefined : authorOf(viewOf(ng, node));
  return (
    `@defer${triggers.length > 0 ? ` (${triggers.join('; ')})` : ''}` +
    `${author === undefined ? '' : ` written by ${nameOf(author)}`}, in its ${state} state` +
    (isTimed(block) ? ', timed by `Date`, which `freeze-clock` holds still' : '')
  );
}
