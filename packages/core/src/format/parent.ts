// compass: variance-authority.normalization.provenance

/**
 * Up the tree, crossing out of a shadow root to its host. Core is compiled
 * without the DOM, so the caller says what a node is: `parentOf<Node>(at)`.
 */
export function parentOf<N extends object>(node: {
  readonly parentNode: N | null;
  /** On a shadow root only. */
  readonly host?: N;
}): N | null {
  return node.parentNode ?? node.host ?? null;
}
