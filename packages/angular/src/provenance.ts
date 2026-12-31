import {
  propsDigest,
  type Digest,
  type OwnerFrame,
  type Provenance,
  type SourceLocation,
} from '@variance-authority/core/format';
import { authorOf, classOf, type AngularDebug, type Component } from './runtime.js';
import type { Tree } from './tree.js';

/**
 * Who wrote a node and which components enclose it, read once per collection.
 *
 * The author and the enclosing component differ for projected content and for a
 * template passed as an input: `<app-card><em>In stock</em></app-card>` is
 * enclosed by the card and written by the page that uses it.
 *
 * The element a component is attached to is the component's own, as the
 * outermost element a React component returns is, and its frame says who placed
 * it. Named after the page that placed it, it would take everything the
 * component renders inside it into the page's own content, and an edit to the
 * component would name the page.
 */
export function provenanceReader(ng: AngularDebug, tree: Tree): (element: Element) => Provenance | undefined {
  const digests = new Map<Component, Digest>();
  const chains = new Map<Node, readonly Enclosing[]>();

  const writtenBy = (node: Node): Component | undefined => {
    const view = tree.viewOf(node);
    if (view === undefined) return undefined;
    const author = authorOf(view) ?? ng.getOwningComponent(node) ?? undefined;
    return classOf(author) === undefined ? undefined : author;
  };

  const frameOf = (component: Component, host: Node): OwnerFrame => {
    let digest = digests.get(component);
    if (digest === undefined) digests.set(component, (digest = propsDigest(inputsOf(ng, component))));
    const author = writtenBy(host);
    return {
      name: nameOf(component),
      propsDigest: digest,
      ...(author === undefined ? {} : { createdBy: nameOf(author) }),
    };
  };

  /** The components around a node, innermost first, itself included when it hosts one. */
  const enclosing = (start: Node): readonly Enclosing[] => {
    const climbed: Node[] = [];
    let node: Node | undefined = start;
    while (node !== undefined && !chains.has(node)) {
      chains.set(node, []);
      climbed.push(node);
      node = tree.above(node);
    }
    let chain = node === undefined ? [] : chains.get(node)!;
    for (const each of climbed.reverse()) {
      const component = each.nodeType === 1 ? ng.getComponent(each as Element) : null;
      if (classOf(component) !== undefined) {
        chain = [{ component: component!, host: each, frame: frameOf(component!, each) }, ...chain];
      }
      chains.set(each, chain);
    }
    return chain;
  };

  return (element) => {
    const chain = enclosing(element);
    const author = chain[0]?.host === element ? chain[0].component : writtenBy(element);
    if (chain.length === 0 && author === undefined) return undefined;
    const source = sourceOf(author ?? chain[0]!.component);
    return {
      owners: chain.map(({ frame }) => frame),
      ...(author === undefined ? {} : { createdBy: nameOf(author) }),
      ...(source === undefined ? {} : { source }),
    };
  };
}

interface Enclosing {
  readonly component: Component;
  /** The element the component is attached to. */
  readonly host: Node;
  readonly frame: OwnerFrame;
}

/** The name a component was declared with. The class can carry another, since a bundler renames it. */
export function nameOf(component: Component): string {
  const type = classOf(component);
  return type?.ɵcmp?.debugInfo?.className ?? type?.name ?? 'anonymous';
}

/** Where the component's class is declared, which is the only position Angular records. */
function sourceOf(component: Component): SourceLocation | undefined {
  const { filePath, lineNumber } = classOf(component)?.ɵcmp?.debugInfo ?? {};
  return filePath === undefined || lineNumber === undefined
    ? undefined
    : { file: filePath, line: lineNumber, column: 0 };
}

/** The inputs a component was given, by the name a template uses for them. */
function inputsOf(ng: AngularDebug, component: Component): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  for (const [name, declared] of Object.entries(ng.getDirectiveMetadata?.(component)?.inputs ?? {})) {
    if (typeof declared !== 'string') continue;
    try {
      const held = (component as Record<string, unknown>)[declared];
      inputs[name] = ng.isSignal?.(held) === true ? (held as () => unknown)() : held;
    } catch {
      // A required input that was never set throws when it is read.
    }
  }
  return inputs;
}
