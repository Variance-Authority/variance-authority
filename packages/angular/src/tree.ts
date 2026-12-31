import { openerOf, viewOf, type AngularDebug, type View } from './runtime.js';

/** The page as Angular nests it, which differs from the document where an overlay is placed elsewhere. */
export interface Tree {
  readonly viewOf: (node: Node) => View | undefined;
  /** What encloses a node: its parent in the document, or for an overlay the node it was opened from. */
  readonly above: (node: Node) => { readonly node: Node; readonly moved: boolean } | undefined;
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
      if (parent !== undefined && view(parent) !== undefined) return { node: parent, moved: false };
      const own = view(node);
      const opener = own === undefined ? undefined : openerOf(own);
      if (opener !== undefined && !around(opener).contains(node)) return { node: opener, moved: true };
      return parent === undefined ? undefined : { node: parent, moved: false };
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

/** The parent element, through a shadow root to its host. */
function parentOf(node: Node): Element | undefined {
  const parent = node.parentNode;
  if (parent === null) return undefined;
  if (parent.nodeType === 1) return parent as Element;
  return (parent as Partial<ShadowRoot>).host;
}

/** An anchor is a comment, which contains nothing: what it stands in is its parent. */
function around(opener: Node): Node {
  return opener.nodeType === 1 ? opener : (opener.parentNode ?? opener);
}
