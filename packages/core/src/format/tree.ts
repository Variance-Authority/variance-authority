// compass: variance-authority.normalization

/**
 * What a node stands in: its parent, or the host of the shadow root it is.
 *
 * Structural, because `core` may not assume `Node` exists (ADR-0001). Only a
 * fragment is asked for its host, since a link has one too: the host of its URL.
 */
export function parentAcross<N extends { readonly nodeType: number; readonly parentNode: N | null }>(node: N): N | null {
  if (node.parentNode !== null || node.nodeType !== 11) return node.parentNode;
  return (node as { readonly host?: N }).host ?? null;
}
