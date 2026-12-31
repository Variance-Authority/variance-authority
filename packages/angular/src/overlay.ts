import { angularDebug } from './runtime.js';
import { entriesOf, treeOf, type Tree } from './tree.js';

/**
 * What the subject rendered elsewhere in the document: a menu, a dialog or a
 * tooltip opened from a component inside it. Its content is answered, never the
 * container it was placed in.
 *
 * An overlay that a service opened names no opener. It belongs to the
 * application, so it is answered for a subject that holds the application's root.
 */
export function overlaysOf(root: Element): Element[] {
  const ng = angularDebug();
  return ng === undefined ? [] : overlaysIn(treeOf(ng), root);
}

export function overlaysIn(tree: Tree, root: Element): Element[] {
  const holdsApplication = root.matches('[ng-version]') || root.querySelector('[ng-version]') !== null;
  const found: Element[] = [];
  for (const entry of entriesOf(tree, root.ownerDocument)) {
    if (root.contains(entry) || entry.contains(root)) continue;
    if (found.some((overlay) => overlay.contains(entry))) continue;
    if (openedUnder(tree, root, entry) ?? holdsApplication) found.push(entry);
  }
  return found;
}

/** Whether an entry was opened from inside the subject, or `undefined` when nothing on the page opened it. */
function openedUnder(tree: Tree, root: Element, entry: Element): boolean | undefined {
  if (entry.matches('[ng-version]')) return false;
  let opened = false;
  const seen = new Set<Node>();
  for (let step = tree.above(entry); step !== undefined && !seen.has(step.node); step = tree.above(step.node)) {
    if (root.contains(step.node)) return true;
    seen.add(step.node);
    opened ||= step.moved;
  }
  return opened ? false : undefined;
}
