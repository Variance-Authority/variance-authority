// compass: variance-authority.normalization
import type { RawNode } from './capture.js';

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

/** Visit a captured node and everything under it: itself, its children, then what its shadow root holds. */
export function walkCaptured(node: RawNode, visit: (node: RawNode) => void): void {
  visit(node);
  for (const child of node.children) walkCaptured(child, visit);
  for (const child of node.shadowChildren ?? []) walkCaptured(child, visit);
}
