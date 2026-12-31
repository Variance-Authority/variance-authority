import { matchTrees } from '../compare/diff/match.js';
import type { SemanticNode } from '../format/snapshot.js';
import type { ComponentBands } from './component-hash.js';
import { isDigest, ownTextOf } from './landmark.js';

/** An element that only one side of a comparison has, as a reader would point at it. */
export interface ElementChange {
  readonly presence: 'added' | 'removed';
  /** Its role, or its tag where it has none. */
  readonly kind: string;
  /** Its accessible name, or its own text. Absent when it has neither. */
  readonly label?: string;
}

/** An element that can be named, and the component it is named under. */
interface Named {
  readonly component: string;
  readonly change: ElementChange;
}

/** Roles that say an element has no meaning of its own, so its tag says more. */
const NO_ROLE: ReadonlySet<string> = new Set(['generic', 'none', 'presentation']);

/**
 * Each entry of `moved`, with the elements its component gained or lost.
 *
 * Read from the pairing the region join already uses. An element that was
 * wrapped, or moved to another parent, has no pair on either side; the two
 * sides are cancelled one for one, so only what is on one side of the whole
 * page is named. An element inside one already named for the same component is
 * left out: a deleted form is one line, not one for each field.
 */
export function withElements(
  moved: readonly ComponentBands[],
  before: SemanticNode,
  after: SemanticNode,
): readonly ComponentBands[] {
  if (moved.length === 0) return moved;

  const { removed, added } = matchTrees(before, after);
  const gone = nameable(removed, 'removed');
  const arrived = nameable(added, 'added');
  cancel(gone, arrived);

  const elements = new Map<string, ElementChange[]>();
  outermost(removed, gone, elements);
  outermost(added, arrived, elements);

  return moved.map((entry) => {
    const own = elements.get(entry.component);
    return own === undefined ? entry : { ...entry, elements: own };
  });
}

/** Every element under these roots that a reader could be pointed at. */
function nameable(
  roots: readonly SemanticNode[],
  presence: ElementChange['presence'],
): Map<SemanticNode, Named> {
  const named = new Map<SemanticNode, Named>();
  const visit = (node: SemanticNode): void => {
    // A rule the operator wrote says this subtree is not to be reported on.
    if (node.tag === '#text' || node.ignoredBy !== undefined) return;
    const component = componentOf(node);
    const role = node.role === undefined || NO_ROLE.has(node.role) ? undefined : node.role;
    const label = labelOf(node);
    if (component !== undefined && (role !== undefined || label !== undefined)) {
      const kind = role ?? node.tag;
      named.set(node, { component, change: { presence, kind, ...(label === undefined ? {} : { label }) } });
    }
    node.children.forEach(visit);
  };
  roots.forEach(visit);
  return named;
}

/** Drop, one for one, what both sides hold: it moved, and was neither added nor removed. */
function cancel(gone: Map<SemanticNode, Named>, arrived: Map<SemanticNode, Named>): void {
  const waiting = new Map<string, SemanticNode[]>();
  for (const [node, named] of gone) {
    const key = identityOf(named);
    const same = waiting.get(key);
    if (same === undefined) waiting.set(key, [node]);
    else same.push(node);
  }
  for (const [node, named] of arrived) {
    const twin = waiting.get(identityOf(named))?.shift();
    if (twin === undefined) continue;
    gone.delete(twin);
    arrived.delete(node);
  }
}

function identityOf({ component, change }: Named): string {
  return JSON.stringify([component, change.kind, change.label]);
}

/** The outermost of these elements in each component, in document order. */
function outermost(
  roots: readonly SemanticNode[],
  named: ReadonlyMap<SemanticNode, Named>,
  into: Map<string, ElementChange[]>,
): void {
  const visit = (node: SemanticNode, covered: ReadonlySet<string>): void => {
    const own = named.get(node);
    if (own === undefined || covered.has(own.component)) {
      node.children.forEach((child) => visit(child, covered));
      return;
    }
    const listed = into.get(own.component) ?? [];
    if (own.change.label !== undefined) {
      listed.push(own.change);
      into.set(own.component, listed);
      node.children.forEach((child) => visit(child, new Set([...covered, own.component])));
      return;
    }
    // `list` says less than the items in it, so it is named only without them.
    const held = listed.length;
    into.set(own.component, listed);
    node.children.forEach((child) => visit(child, covered));
    if (listed.length === held) listed.push(own.change);
  };
  roots.forEach((root) => visit(root, new Set()));
}

/** Who wrote this element, or nothing where its provenance was not read. */
function componentOf(node: SemanticNode): string | undefined {
  const nearest = node.provenance?.owners[0];
  return nearest === undefined ? undefined : (node.provenance?.createdBy ?? nearest.name);
}

function labelOf(node: SemanticNode): string | undefined {
  return [node.name, node.text, ownTextOf(node)]
    .map((held) => held?.replace(/\s+/g, ' ').trim())
    .find((held) => held !== undefined && held !== '' && !isDigest(held));
}
