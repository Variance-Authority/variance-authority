// compass: variance-authority.normalization.provenance
import { propsDigest, type OwnerFrame } from '@variance-authority/core/format';
import type { Instance } from './vnode.js';

/** A component and the file its compiler wrote on it. */
export interface VuePlace {
  readonly name: string;
  /** As the compiler wrote it: an absolute path. */
  readonly file: string;
  readonly line: number;
}

interface ComponentType {
  readonly name?: unknown;
  readonly displayName?: unknown;
  /** From the file name, by the compiler, for `<script setup>`. */
  readonly __name?: unknown;
  /** In development builds only. */
  readonly __file?: unknown;
  readonly __isKeepAlive?: unknown;
  readonly __asyncLoader?: unknown;
}

/** `Anonymous` when the build left no name, as in a production build of a file with only a template. */
export function nameOf({ type }: Instance): string {
  const { name, displayName, __name } = type as ComponentType;
  const written = [displayName, name, __name].find((it) => typeof it === 'string' && it !== '');
  return (written as string | undefined) ?? fileOf(type)?.match(/([^\\/]+?)(?:\.\w+)?$/)?.[1] ?? 'Anonymous';
}

/**
 * The file has no line to name: a single-file component is the whole file. A
 * production build made for devtools carries a bare file name, which is no path.
 */
export function vuePlace(instance: Instance): VuePlace | null {
  const file = fileOf(instance.type);
  return file === undefined || !/[\\/]/.test(file) ? null : { name: nameOf(instance), file, line: 1 };
}

/** `instance`, or the nearest above it that the application wrote, innermost first. */
export function* applicationChain(instance: Instance | null): Iterable<Instance> {
  for (let at = instance; at !== null; at = at.parent) if (!isBuiltIn(at.type)) yield at;
}

/** The component that wrote something created while `author` was rendering. */
export function authorName(author: Instance | null): string | undefined {
  for (const instance of applicationChain(author)) return nameOf(instance);
  return undefined;
}

export function frameOf(instance: Instance): OwnerFrame {
  const createdBy = authorName(instance.vnode.ctx);
  return {
    name: nameOf(instance),
    propsDigest: propsDigest(given(instance.vnode.props)),
    ...(createdBy === undefined ? {} : { createdBy }),
  };
}

/**
 * What the parent passed, without what it addressed to Vue. Read from the vnode,
 * where a class or a listener the component does not declare is still beside its
 * props, and where the slots are not.
 */
function given(props: Instance['vnode']['props']): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(props ?? {}).filter(([key]) => !/^(?:key|ref|ref_for|ref_key|onVnode[A-Z].*)$/.test(key)),
  );
}

const TRANSITIONS = new Set<unknown>(['Transition', 'BaseTransition', 'TransitionGroup']);

/** What Vue puts in the tree itself, which nobody working on the application can open. */
function isBuiltIn(type: unknown): boolean {
  const { name, displayName, __isKeepAlive, __asyncLoader } = type as ComponentType;
  return (
    __isKeepAlive === true ||
    __asyncLoader !== undefined ||
    // Vue marks its transitions with nothing but their names.
    (fileOf(type) === undefined && TRANSITIONS.has(displayName ?? name))
  );
}

function fileOf(type: unknown): string | undefined {
  const file = (type as ComponentType).__file;
  return typeof file === 'string' && file !== '' ? file : undefined;
}
