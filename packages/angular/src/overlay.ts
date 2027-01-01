import { applicationAround, applicationOf, applicationsIn } from './runtime.js';
import { entriesOf, type Tree } from './tree.js';

/**
 * What the subject rendered elsewhere in the document: a menu, a dialog or a
 * tooltip opened from a component inside it. Its content is answered, never the
 * container it was placed in.
 *
 * An overlay that a service opened names no opener. It belongs to the
 * application that rendered it, so it is answered for a subject that holds that
 * application's root, and not for one that holds another's.
 */
export function overlaysIn(tree: Tree, root: Element): Element[] {
  const holds = holdingOf(tree, root);
  const found: Element[] = [];
  for (const entry of entriesOf(tree, root.ownerDocument)) {
    if (root.contains(entry) || entry.contains(root)) continue;
    if (found.some((overlay) => overlay.contains(entry))) continue;
    if (holds(entry)) found.push(entry);
  }
  return found;
}

/** Tells whether a node belongs to the subject, wherever in the document it was placed. */
export function holdingOf(tree: Tree, root: Element): (node: Node) => boolean {
  const roots = applicationAround(root) === root ? [root, ...applicationsIn(root)] : applicationsIn(root);
  const held = new Set(roots.map((application) => applicationOf(tree.viewOf(application))));
  return (node) => openedUnder(tree, root, node) ?? held.has(applicationOf(tree.viewOf(node)));
}

/**
 * Whether a node stands in the subject or was opened from inside it, or
 * `undefined` when the climb ends outside every application root, as it does
 * from a dialog a service opened and from a menu opened inside that dialog.
 */
function openedUnder(tree: Tree, root: Element, start: Node): boolean | undefined {
  const seen = new Set<Node>();
  for (let node: Node | undefined = start; node !== undefined && !seen.has(node); node = tree.above(node)) {
    if (root.contains(node)) return true;
    if (node.nodeType === 1 && applicationAround(node as Element) === node) return false;
    seen.add(node);
  }
  return undefined;
}
