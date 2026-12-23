import { resolve } from 'node:path';
import { type WorkspaceCheckout, type WorkspacePackage, openWorkspace } from '@variance-authority/sense/checkout';
import { type ImportTargets, importTargets } from './entry.js';
import { parsed } from './manifest-read.js';

/**
 * What a workspace publishes, read from the manifests rather than from a build.
 *
 * A `package.json` is the thing npm uploads and the thing another project reads.
 * Everything else — a `dist` directory, an emitted `.d.ts`, a bundle — is
 * something a build produced from it, true of one checkout at one moment. So the
 * `exports` map is the authority on which subpaths exist, and the source behind
 * each one is found by undoing the mapping the manifest points through, not by
 * reading what the mapping produced.
 */

/**
 * What a manifest says about the shape of what it publishes.
 *
 * Where the code is, which subpath opens what, what lands in the tarball, what
 * ends up on a `PATH`. Everything is recorded present-or-absent, so a package
 * that *starts* declaring `engines` or `sideEffects` is a change rather than a
 * silence.
 *
 * Dependencies are deliberately absent, peers included. A dependency graph is a
 * different subject with different questions — which range, which duplicate,
 * which transitive licence — and tools exist that answer them. This reads what a
 * package *offers*, not what it *needs*. `version` is absent for a duller
 * reason: it moves every release and would drown the signal.
 */
export const OFFERED: readonly string[] = [
  'type',
  'main',
  'types',
  'exports',
  'files',
  'bin',
  'engines',
  'sideEffects',
];

/** One subpath an `exports` map opens, and the source file behind it. */
export interface Entrypoint {
  readonly subpath: string;
  readonly source: string;
}

/** A published package, as its own manifest declares it. */
export interface Offering {
  readonly name: string;
  readonly dir: string;
  readonly declared: Readonly<Record<string, unknown>>;
  /** Whether the manifest declares an entry, any of `exports`, `main`, `types` or `typings`: read from the whole manifest, whichever keys `declared` records. */
  readonly entry: boolean;
  readonly entrypoints: readonly Entrypoint[];
  /** Published subpaths whose source could not be established. */
  readonly unreadable?: readonly string[];
}

export interface OfferingOptions {
  /** Manifest keys to record. Defaults to {@link OFFERED}. */
  readonly offered?: readonly string[];
  /** Record an unreadable opening and continue. Strict when absent. */
  readonly tolerant?: boolean;
}

/** What the manifests of a workspace say, from one read of each. */
export interface WorkspaceManifests {
  /** As {@link readOfferings} reads them. */
  readonly offerings: readonly Offering[];
  /** As {@link readImportTargets} reads them. */
  readonly targets: ImportTargets;
}

/** The workspace packages an import between packages is followed into, from the manifests alone. */
export function readImportTargets(root: string): ImportTargets {
  return targetsOf(openWorkspace(resolve(root)));
}

/**
 * {@link readOfferings} and {@link readImportTargets} at once. A workspace can
 * list thousands of members, and each of the two lists them and reads every
 * manifest for itself. Every read goes through `checkout`, which a caller
 * opens itself to ask afterwards what it looked at.
 */
export function readWorkspaceManifests(
  root: string,
  options: OfferingOptions = {},
  checkout: WorkspaceCheckout = openWorkspace(resolve(root)),
): WorkspaceManifests {
  return { offerings: offeringsOf(checkout, options), targets: targetsOf(checkout) };
}

/**
 * Every published package of a workspace, and the source each entrypoint opens.
 *
 * `private: true` is the only filter, and it is the manifest's own word for *do
 * not publish this*. A subpath whose condition names no declarations is recorded
 * under `declared` and not opened: a package may publish a file it has no
 * declarations for, and pretending otherwise would either invent a source or
 * drop the subpath.
 */
export function readOfferings(root: string, options: OfferingOptions = {}): readonly Offering[] {
  return offeringsOf(openWorkspace(resolve(root)), options);
}

function offeringsOf(checkout: WorkspaceCheckout, options: OfferingOptions): readonly Offering[] {
  return checkout.offerings(options.offered ?? OFFERED).map((read) => offeringOf(read, options));
}

function targetsOf(checkout: WorkspaceCheckout): ImportTargets {
  // bound: one row per workspace member the root lists, never per file.
  return importTargets(checkout.members().map(({ path, text }) => parsed(path, text)));
}

/** One package as it was read; throws the first thing not read of it unless `tolerant`. */
function offeringOf({ name, dir, declared, entry, entrypoints, unreadable }: WorkspacePackage, { tolerant }: OfferingOptions): Offering {
  const [first] = unreadable;
  if (first !== undefined && tolerant !== true) throw new Error(first.why);
  return {
    name,
    dir,
    declared: JSON.parse(declared) as Record<string, unknown>,
    entry,
    entrypoints,
    ...(first === undefined ? {} : { unreadable: unreadable.map(({ what, why }) => `${what} — ${why}`) }),
  };
}
