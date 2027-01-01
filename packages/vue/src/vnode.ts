// compass: variance-authority.normalization.provenance
import { parentAcross } from '@variance-authority/core/format';

/**
 * What Vue 3 keeps on the page, read as data.
 *
 * `render` writes the tree it mounted onto the container, as `_vnode`, in
 * development and in production. Everything here is reached from there: the
 * marks Vue writes on the elements themselves exist in development only.
 */

export interface VNode {
  readonly __v_isVNode: true;
  readonly type: unknown;
  readonly props: Readonly<Record<string, unknown>> | null;
  readonly children: unknown;
  readonly el: Node | null;
  readonly anchor: Node | null;
  /** The instance that was rendering when this was created: its author. */
  readonly ctx: Instance | null;
  readonly component: Instance | null;
  readonly suspense: { readonly activeBranch: VNode | null; readonly pendingBranch: VNode | null } | null;
}

export interface Instance {
  readonly type: unknown;
  readonly parent: Instance | null;
  readonly vnode: VNode;
  readonly subTree: VNode | null;
}

/** An element Vue created: the instance whose tree holds it, and the one that wrote it. */
export interface Placed {
  readonly instance: Instance | null;
  readonly author: Instance | null;
  readonly standsFor: Boundary | null;
}

/** Where something sits in the component tree when that is not where it sits in the document. */
interface Seat {
  readonly at: Node;
  readonly within: Teleported | null;
  /** The nearest boundary that shows this only until what it waits for arrives. */
  readonly standsFor: Boundary | null;
}

export interface Teleported extends Seat {
  /** The outermost elements it renders, in component order. */
  readonly elements: Element[];
}

export interface Boundary extends Seat {
  readonly pending: boolean;
  readonly instance: Instance | null;
  readonly author: Instance | null;
}

export interface VuePage {
  readonly containers: readonly Node[];
  readonly elements: ReadonlyMap<Node, Placed>;
  readonly teleports: readonly Teleported[];
  readonly boundaries: readonly Boundary[];
}

/** Every Vue tree in the document, shadow roots included, as it is now. */
export function readVue(document: Document): VuePage {
  const containers: Node[] = [];
  const elements = new Map<Node, Placed>();
  const teleports: Teleported[] = [];
  const boundaries: Boundary[] = [];

  function walk(vnode: unknown, instance: Instance | null, seat: Seat, top: Element[] | null): void {
    if (!isVNode(vnode)) return;
    const { type, el, ctx: author, component, suspense } = vnode;

    if (component !== null) return walk(component.subTree, component, seat, top);

    if (suspense !== null) {
      const pending = suspense.pendingBranch !== null;
      const boundary: Boundary = { ...seat, at: el ?? seat.at, pending, instance, author };
      boundaries.push(boundary);
      return walk(suspense.activeBranch, instance, pending ? { ...seat, standsFor: boundary } : seat, top);
    }

    let inner = seat;
    let outermost = top;
    if (isTeleport(type) && !isRenderedInPlace(vnode)) {
      const teleported: Teleported = { ...seat, at: el ?? seat.at, elements: [] };
      teleports.push(teleported);
      inner = { ...seat, at: teleported.at, within: teleported };
      outermost = teleported.elements;
    } else if (isElement(el) && (typeof type === 'string' || isStatic(type))) {
      // A run of static markup is one vnode, from its first node to its last.
      const last = isStatic(type) ? vnode.anchor : el;
      for (let node: Node | null = el; node !== null; node = node === last ? null : node.nextSibling) {
        if (!isElement(node)) continue;
        elements.set(node, { instance, author, standsFor: seat.standsFor });
        top?.push(node);
      }
      inner = { ...seat, at: el };
      outermost = null;
    }

    if (!Array.isArray(vnode.children)) return;
    for (const child of vnode.children) walk(child, instance, inner, outermost);
  }

  for (const container of nodesOf(document)) {
    const tree = (container as { _vnode?: unknown })._vnode;
    if (!isVNode(tree)) continue;
    containers.push(container);
    walk(tree, null, { at: container, within: null, standsFor: null }, null);
  }
  return { containers, elements, teleports, boundaries };
}

/** Whether a Vue application is on, above or under `root`, or teleported it here. */
export function reaches(page: VuePage, root: Node): boolean {
  return (
    page.containers.some((container) => isUnder(container, root) || isUnder(root, container)) ||
    placeOf(page, root) !== null
  );
}

/**
 * The nearest element Vue recorded, from `node` up. Markup set as a string has
 * no record of its own, and an optimised update drops those of elements that
 * cannot change; both belong where the element holding them does.
 */
export function placeOf(page: VuePage, node: Node): Placed | null {
  if (page.elements.size === 0) return null;
  for (let at: Node | null = node; at !== null; at = parentAcross(at)) {
    const placed = page.elements.get(at);
    if (placed !== undefined) return placed;
  }
  return null;
}

/** Whether `root` holds this, in the document or through what it teleported. */
export function isHeldBy(root: Node, { at, within }: Seat): boolean {
  return isUnder(at, root) || (within !== null && isHeldBy(root, within));
}

/** The boundaries whose arrival `root` waits for: those it holds, and those it is shown in place of. */
export function boundariesOf(page: VuePage, root: Node): Boundary[] {
  const found = new Set(page.boundaries.filter((boundary) => isHeldBy(root, boundary)));
  for (let at = placeOf(page, root)?.standsFor ?? null; at !== null; at = at.standsFor) found.add(at);
  return [...found];
}

function isUnder(node: Node, root: Node): boolean {
  for (let at: Node | null = node; at !== null; at = parentAcross(at)) if (at === root) return true;
  return false;
}

function* nodesOf(scope: Document | ShadowRoot): Iterable<Node> {
  yield scope;
  for (const element of scope.querySelectorAll('*')) {
    yield element;
    if (element.shadowRoot !== null) yield* nodesOf(element.shadowRoot);
  }
}

function isVNode(value: unknown): value is VNode {
  return typeof value === 'object' && value !== null && (value as VNode).__v_isVNode === true;
}

function isTeleport(type: unknown): boolean {
  return (type as { readonly __isTeleport?: unknown } | null)?.__isTeleport === true;
}

/** `disabled` written alone in a template arrives as the empty string. */
function isRenderedInPlace({ props }: VNode): boolean {
  const disabled = props?.['disabled'];
  return disabled === '' || Boolean(disabled);
}

function isStatic(type: unknown): boolean {
  return type === Symbol.for('v-stc');
}

function isElement(node: Node | null): node is Element {
  return node?.nodeType === 1;
}
