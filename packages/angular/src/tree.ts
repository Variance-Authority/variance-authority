import { parentAcross } from '@variance-authority/core/format';
import { isRendered, openerOf, viewOf, type AngularDebug, type View } from './runtime.js';

/** The page as Angular nests it, which differs from the document where an overlay is placed elsewhere. */
export interface Tree {
  readonly viewOf: (node: Node) => View | undefined;
  /** What encloses a node: its parent in the document, or for an overlay the node it was opened from. */
  readonly above: (node: Node) => Node | undefined;
}

/** The nesting of one reading, which asks Angular about each node once. */
export function treeOf(ng: AngularDebug): Tree {
  const views = new Map<Node, View | undefined>();
  const view = (node: Node): View | undefined => {
    if (!views.has(node)) views.set(node, viewOf(ng, node));
    return views.get(node);
  };

  return {
    viewOf: view,
    above(node) {
      const parent = parentOf(node);
      // Beside another node Angular rendered, the document already says what encloses it.
      if (parent !== undefined && view(parent) !== undefined) return parent;
      const own = view(node);
      const opener = own === undefined ? undefined : openerOf(own);
      if (opener !== undefined && !around(opener).contains(node)) return opener;
      return parent;
    },
  };
}

/** Every node Angular rendered under a parent it did not render, in document order: roots and overlays. */
export function entriesOf(tree: Tree, scope: ParentNode): Element[] {
  return [...scope.querySelectorAll('*')].filter((element) => {
    if (!('__ngContext__' in element) || tree.viewOf(element) === undefined) return false;
    const parent = parentOf(element);
    return parent === undefined || tree.viewOf(parent) === undefined;
  });
}

/** The comments Angular anchors its containers to, a `@defer` block's among them, open shadow roots included. */
export function anchorsUnder(scope: Document | ShadowRoot): Node[] {
  const found: Node[] = [];
  // 129 is elements and comments: the first lead to shadow roots, the second are the anchors.
  const walker = document.createTreeWalker(scope, 129);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeType === 8 && isRendered(node)) found.push(node);
    const shadow = (node as Element).shadowRoot;
    if (shadow != null) found.push(...anchorsUnder(shadow));
  }
  return found;
}

/** What a node stands in. A shadow root is passed over for its host, since the host does not contain it. */
function parentOf(node: Node): Node | undefined {
  const parent = parentAcross(node);
  return (parent?.nodeType === 11 ? parentAcross(parent) : parent) ?? undefined;
}

/** An anchor is a comment, which contains nothing: what it stands in is its parent. */
function around(opener: Node): Node {
  return opener.nodeType === 1 ? opener : (opener.parentNode ?? opener);
}
