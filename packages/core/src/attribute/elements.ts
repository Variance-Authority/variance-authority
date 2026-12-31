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

/** The nameable elements of one side that are not yet known to be on the other. */
type Unsettled = Map<SemanticNode, Named>;

/**
 * Each entry of `moved`, with the elements its component gained or lost.
 *
 * An element without a pair is not yet one that left: the pairing goes down
 * from matched parents, so a wrapper, a move or a new name breaks it, and an
 * element can be paired with the wrapper now around it. An element is named only
 * when the other page has no element of its kind and label left to answer for it,
 * and it was not reworded in place. One inside an element already named for the
 * same component is left out: a deleted form is one line, not one for each field.
 */
export function withElements(
  moved: readonly ComponentBands[],
  before: SemanticNode,
  after: SemanticNode,
): readonly ComponentBands[] {
  if (moved.length === 0) return moved;

  const { pairs } = matchTrees(before, after);
  const gone = nameable(before, 'removed');
  const arrived = nameable(after, 'added');

  for (const [was, is] of pairs) {
    if (kindOf(was) !== kindOf(is) || labelOf(was) !== labelOf(is)) continue;
    gone.delete(was);
    arrived.delete(is);
  }
  const elsewhere = new Set<SemanticNode>();
  cancel(gone, arrived, elsewhere, identityOf);
  cancel(gone, arrived, elsewhere, ({ change }) => JSON.stringify([change.kind, change.label]));
  dropReworded(before, after, pairs, gone, arrived, elsewhere);

  const elements = new Map<string, ElementChange[]>();
  outermost(before, gone, elements);
  outermost(after, arrived, elements);

  return moved.map((entry) => {
    const own = elements.get(entry.component);
    return own === undefined ? entry : { ...entry, elements: own };
  });
}

/** Every element of this page that a reader could be pointed at. */
function nameable(root: SemanticNode, presence: ElementChange['presence']): Unsettled {
  const named: Unsettled = new Map();
  const visit = (node: SemanticNode): void => {
    // A rule the operator wrote says this subtree is not to be reported on.
    if (node.tag === '#text' || node.ignoredBy !== undefined) return;
    const component = componentOf(node);
    const label = labelOf(node);
    if (component !== undefined && (roleOf(node) !== undefined || label !== undefined)) {
      named.set(node, {
        component,
        change: { presence, kind: kindOf(node), ...(label === undefined ? {} : { label }) },
      });
    }
    node.children.forEach(visit);
  };
  visit(root);
  return named;
}

/** Drop, one for one, what both pages hold under this key, and note it in `elsewhere`. */
function cancel(
  gone: Unsettled,
  arrived: Unsettled,
  elsewhere: Set<SemanticNode>,
  keyOf: (named: Named) => string,
): void {
  const waiting = new Map<string, SemanticNode[]>();
  for (const [node, named] of gone) push(waiting, keyOf(named), node);
  for (const [node, named] of arrived) {
    const twin = waiting.get(keyOf(named))?.shift();
    if (twin === undefined) continue;
    gone.delete(twin);
    arrived.delete(node);
    elsewhere.add(twin).add(node);
  }
}

/**
 * Drop what is one element under another label, from this matched pair down.
 *
 * The pairing alone does not say so: it knows a paragraph by its tag, and pairs
 * the ones left over in order, wherever they stand. Between the same two
 * siblings, as many of a kind that arrived as left are read as the same elements
 * reworded: a counter in a button's name is no new button. Different numbers do
 * not say which was which, so all of them stay.
 */
function dropReworded(
  was: SemanticNode,
  is: SemanticNode,
  pairs: ReadonlyMap<SemanticNode, SemanticNode>,
  gone: Unsettled,
  arrived: Unsettled,
  elsewhere: ReadonlySet<SemanticNode>,
): void {
  /** The children that stayed, under one number on both sides. */
  const stayed = new Map<SemanticNode, number>();
  const below: (readonly [SemanticNode, SemanticNode])[] = [];
  for (const child of was.children) {
    const now = pairs.get(child);
    if (now === undefined || (gone.has(child) && arrived.has(now))) continue;
    const found = elsewhere.has(child) || elsewhere.has(now);
    if (!found) below.push([child, now]);
    // One of a kind that lost its label, or got one, and cannot be named on the other side.
    if (!found && kindOf(child) === kindOf(now)) {
      gone.delete(child);
      arrived.delete(now);
    }
    if (gone.has(child) || arrived.has(now)) continue;
    const number = stayed.size;
    stayed.set(child, number).set(now, number);
  }

  const came = bySlot(is, arrived, stayed);
  for (const [slot, nodes] of bySlot(was, gone, stayed)) {
    const counterparts = came.get(slot);
    if (counterparts?.length !== nodes.length) continue;
    nodes.forEach((node, at) => {
      const counterpart = counterparts[at]!;
      gone.delete(node);
      arrived.delete(counterpart);
      dropReworded(node, counterpart, matchTrees(node, counterpart).pairs, gone, arrived, elsewhere);
    });
  }
  for (const [child, now] of below) dropReworded(child, now, pairs, gone, arrived, elsewhere);
}

/** The unsettled children of this element, by component, kind and the sibling that stayed before each. */
function bySlot(
  parent: SemanticNode,
  unsettled: Unsettled,
  stayed: ReadonlyMap<SemanticNode, number>,
): Map<string, SemanticNode[]> {
  const slots = new Map<string, SemanticNode[]>();
  let after: number | undefined;
  for (const child of parent.children) {
    after = stayed.get(child) ?? after;
    const named = unsettled.get(child);
    if (named !== undefined) push(slots, JSON.stringify([named.component, named.change.kind, after]), child);
  }
  return slots;
}

function push(into: Map<string, SemanticNode[]>, key: string, node: SemanticNode): void {
  const held = into.get(key);
  if (held === undefined) into.set(key, [node]);
  else held.push(node);
}

function identityOf({ component, change }: Named): string {
  return JSON.stringify([component, change.kind, change.label]);
}

/** The outermost of these elements in each component, in document order. */
function outermost(
  root: SemanticNode,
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
  visit(root, new Set());
}

/** Who wrote this element, or nothing where its provenance was not read. */
function componentOf(node: SemanticNode): string | undefined {
  const nearest = node.provenance?.owners[0];
  return nearest === undefined ? undefined : (node.provenance?.createdBy ?? nearest.name);
}

function roleOf(node: SemanticNode): string | undefined {
  return node.role === undefined || NO_ROLE.has(node.role) ? undefined : node.role;
}

function kindOf(node: SemanticNode): string {
  return roleOf(node) ?? node.tag;
}

function labelOf(node: SemanticNode): string | undefined {
  return [node.name, node.text, ownTextOf(node)]
    .map((held) => held?.replace(/\s+/g, ' ').trim())
    .find((held) => held !== undefined && held !== '' && !isDigest(held));
}
