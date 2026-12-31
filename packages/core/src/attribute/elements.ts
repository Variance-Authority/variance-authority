import { matchTrees } from '../compare/diff/match.js';
import type { SemanticNode } from '../format/snapshot.js';
import { authorOf } from './boundary.js';
import type { ComponentBands } from './component-hash.js';
import { isDigest, isRendered, landmarkFor } from './landmark.js';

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
  /** A rule the operator wrote says not to report on it. */
  readonly ignored: boolean;
}

type Elements = Map<SemanticNode, Named>;

/** Roles that say an element has no meaning of its own, so its tag says more. */
const NO_ROLE: ReadonlySet<string> = new Set(['generic', 'none', 'presentation']);

/**
 * Each entry of `moved`, with the elements its component gained or lost.
 *
 * The pairing goes down from matched parents, so an element that was wrapped or
 * moved to another parent has no pair and is still on the page. An element is
 * named when the other page has none of its kind and label left to answer for
 * it. One whose words changed is therefore named on both sides: the trees cannot
 * say whether it was reworded or replaced, and a lost heading must not pass for
 * a new wording.
 */
export function withElements(
  moved: readonly ComponentBands[],
  before: SemanticNode,
  after: SemanticNode,
): readonly ComponentBands[] {
  if (moved.length === 0) return moved;

  const was = nameable(before, 'removed');
  const is = nameable(after, 'added');
  const gone = new Map(was);
  const arrived = new Map(is);

  // The pairs first: they say which of several equal elements is the one that left.
  for (const [left, right] of matchTrees(before, after).pairs) {
    const [one, other] = [was.get(left), is.get(right)];
    if (one === undefined || other === undefined || twinOf(one) !== twinOf(other)) continue;
    gone.delete(left);
    arrived.delete(right);
  }
  // An ignored element answers for an ignored one before it answers for a visible one.
  cancel(gone, arrived, twinOf);
  cancel(gone, arrived, alike);
  cancel(gone, arrived, (named) => JSON.stringify([named.component, wordsOf(named)]));
  cancel(gone, arrived, wordsOf);
  // Only now: a rule written since the baseline covers an element on one page alone.
  for (const side of [was, is, gone, arrived]) {
    for (const [node, { ignored }] of side) if (ignored) side.delete(node);
  }

  const elements = new Map<string, ElementChange[]>();
  outermost(before, was, gone, elements);
  outermost(after, is, arrived, elements);

  return moved.map((entry) => {
    const own = elements.get(entry.component);
    return own === undefined ? entry : { ...entry, elements: own };
  });
}

/** Every element of this page that a reader could be pointed at. */
function nameable(root: SemanticNode, presence: ElementChange['presence']): Elements {
  const named: Elements = new Map();
  const visit = (node: SemanticNode, within: boolean): void => {
    if (node.tag === '#text' || !isRendered(node)) return;
    const ignored = within || node.ignoredBy !== undefined;
    const role = node.role === undefined || NO_ROLE.has(node.role) ? undefined : node.role;
    const label = labelOf(node);
    if (role !== undefined || label !== undefined) {
      named.set(node, {
        component: authorOf(node),
        change: { presence, kind: role ?? node.tag, ...(label === undefined ? {} : { label }) },
        ignored,
      });
    }
    node.children.forEach((child) => visit(child, ignored));
  };
  visit(root, false);
  return named;
}

/** Drop, one for one, what both pages hold under this key. */
function cancel(gone: Elements, arrived: Elements, keyOf: (named: Named) => string): void {
  const waiting = new Map<string, SemanticNode[]>();
  for (const [node, named] of gone) {
    const key = keyOf(named);
    const held = waiting.get(key);
    if (held === undefined) waiting.set(key, [node]);
    else held.push(node);
  }
  for (const [node, named] of arrived) {
    const twin = waiting.get(keyOf(named))?.shift();
    if (twin === undefined) continue;
    gone.delete(twin);
    arrived.delete(node);
  }
}

/**
 * The elements only this page has, in document order.
 *
 * One inside an element already named for the same component is left out: a
 * deleted form is one line, not one for each field. That holds while everything
 * in it went too, so a form that was only renamed still names the field it lost.
 */
function outermost(
  root: SemanticNode,
  all: Elements,
  named: Elements,
  into: Map<string, ElementChange[]>,
): void {
  /** The elements that hold one the other page still has. */
  const kept = new Set<SemanticNode>();
  const holds = (node: SemanticNode): boolean => {
    for (const child of node.children) if (holds(child)) kept.add(node);
    return kept.has(node) || (all.has(node) && !named.has(node));
  };
  holds(root);

  const visit = (node: SemanticNode, covered: ReadonlySet<string>): void => {
    const own = named.get(node);
    if (own === undefined || covered.has(own.component)) {
      node.children.forEach((child) => visit(child, covered));
      return;
    }
    const listed = into.get(own.component) ?? [];
    into.set(own.component, listed);
    if (own.change.label !== undefined) {
      listed.push(own.change);
      const inside = kept.has(node) ? covered : new Set([...covered, own.component]);
      node.children.forEach((child) => visit(child, inside));
      return;
    }
    // `list` says less than the items in it, so it is named only without them.
    const held = listed.length;
    node.children.forEach((child) => visit(child, covered));
    if (listed.length === held) listed.push(own.change);
  };
  visit(root, new Set());
}

function wordsOf({ change }: Named): string {
  return JSON.stringify([change.kind, change.label]);
}

/** The same, told apart by whether an ignore rule covers it. */
function alike(named: Named): string {
  return JSON.stringify([named.ignored, wordsOf(named)]);
}

/** The same, told apart by the component that drew it too. */
function twinOf(named: Named): string {
  return JSON.stringify([named.component, alike(named)]);
}

function labelOf(node: SemanticNode): string | undefined {
  const landmark = landmarkFor(node, undefined);
  return [landmark?.name, landmark?.text]
    .map((held) => held?.replace(/\s+/g, ' ').trim())
    .find((held) => held !== undefined && held !== '' && !isDigest(held));
}
