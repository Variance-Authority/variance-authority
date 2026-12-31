/**
 * What Angular leaves in a page, read structurally.
 *
 * Nothing here imports Angular. The debug functions are the ones Angular puts on
 * `window.ng` for its own developer tools, and the view slots are the positions
 * those tools read. Both are the same in Angular 20, 21 and 22.
 */

/** A component instance, known only by the definition its class carries. */
export type Component = object;

/** One rendered template: an array whose first slots are fixed. */
export type View = readonly unknown[];

/** A `@defer` block, as `ng` describes it. Angular 22 lists `@for` blocks beside them, which have no `state`. */
export interface DeferBlock {
  readonly state?: string;
  readonly triggers?: readonly string[];
  readonly incrementalHydrationState?: string;
  readonly loadingBlock?: { readonly minimumTime?: number | null };
  readonly placeholderBlock?: { readonly minimumTime?: number | null };
  readonly rootNodes?: readonly Node[];
  readonly hostNode?: Node;
}

/** The part of `window.ng` that is read. Angular publishes it in a development build only. */
export interface AngularDebug {
  getComponent(element: Element): Component | null;
  getOwningComponent(node: Node): Component | null | undefined;
  getDirectiveMetadata?(component: Component): { readonly inputs?: Readonly<Record<string, string>> } | null;
  isSignal?(value: unknown): boolean;
  /** Angular 20 and 21. */
  ɵgetDeferBlocks?(node: Node): readonly DeferBlock[];
  /** Angular 22 and later. */
  ɵgetControlFlowBlocks?(node: Node): readonly DeferBlock[];
}

/** What the compiler records about a component in a development build. */
interface ComponentClass {
  readonly name: string;
  readonly ɵcmp?: {
    readonly debugInfo?: { readonly className?: string; readonly filePath?: string; readonly lineNumber?: number } | null;
  };
}

const HOST = 0;
/** `true` in a container of inserted views, and the template's description in a view. */
const TYPE = 1;
const PARENT = 3;
const CONTEXT = 8;
const ENVIRONMENT = 10;
const DECLARATION_COMPONENT_VIEW = 15;

/** `window.ng`, or `undefined` where Angular published nothing, as in production. */
export function angularDebug(): AngularDebug | undefined {
  const { ng } = globalThis as { ng?: Partial<AngularDebug> };
  return typeof ng?.getOwningComponent === 'function' && typeof ng.getComponent === 'function'
    ? (ng as AngularDebug)
    : undefined;
}

/** Whether Angular rendered this very node, in any build. */
export function isRendered(node: Node): boolean {
  return (node as { __ngContext__?: unknown }).__ngContext__ != null;
}

/** The root element of the application a node stands in, which Angular marks in any build. */
export function applicationAround(element: Element): Element | null {
  return element.closest('[ng-version]');
}

/** The root elements of the applications inside a node. One that is itself a root is answered by `applicationAround`. */
export function applicationsIn(scope: ParentNode): Element[] {
  return [...scope.querySelectorAll('[ng-version]')];
}

/**
 * What tells one application's views from another's: its scheduler, of which
 * every application has one and which each view it renders carries.
 */
export function applicationOf(view: View | undefined): unknown {
  return (view?.[ENVIRONMENT] as { readonly changeDetectionScheduler?: unknown } | undefined)?.changeDetectionScheduler;
}

/** The class of a component, or `undefined` for a value that is not one. */
export function classOf(component: unknown): ComponentClass | undefined {
  if (typeof component !== 'object' || component === null) return undefined;
  const type = (component as { constructor?: unknown }).constructor as ComponentClass | undefined;
  return type?.ɵcmp == null ? undefined : type;
}

/** The view a node was rendered in, or `undefined` for one that no template wrote, such as `innerHTML`. */
export function viewOf(ng: AngularDebug, node: Node): View | undefined {
  // Angular first writes a number on a node and exchanges it for the view when asked about it.
  ng.getOwningComponent(node);
  const context = (node as { __ngContext__?: { readonly lView?: unknown } | number | null }).__ngContext__;
  const view = typeof context === 'object' ? context?.lView : undefined;
  return Array.isArray(view) ? view : undefined;
}

/**
 * The component whose template a view was written in, wherever it was rendered.
 * Angular records it on every view it creates, so a view that names none has no
 * author: what encloses it did not write it.
 */
export function authorOf(view: View | undefined): Component | undefined {
  const declared = view?.[DECLARATION_COMPONENT_VIEW];
  const component = Array.isArray(declared) ? (declared[CONTEXT] as unknown) : undefined;
  return classOf(component) === undefined ? undefined : (component as Component);
}

/**
 * The node a view was opened from: the host of the component whose template it
 * is, or the anchor of the container it was inserted in. `undefined` when
 * nothing on the page opened it.
 */
export function openerOf(view: View): Node | undefined {
  const parent = view[PARENT];
  if (!Array.isArray(parent)) return undefined;
  // In a container the slot holds the element the view was first placed in, which an overlay has since left.
  let node: unknown = (parent[TYPE] === true ? undefined : view[HOST]) ?? parent[HOST];
  // A container on a component's own host keeps that component's view in the slot.
  while (Array.isArray(node)) node = node[HOST];
  return typeof (node as Node | null | undefined)?.nodeType === 'number' ? (node as Node) : undefined;
}
