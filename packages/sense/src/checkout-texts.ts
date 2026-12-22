// compass: variance-authority.reach.source-scan

import { native, nativeRefusal } from './addon.js';
import type { NativeScanner } from './native.js';
import type { CheckoutLook, NativeWorkspaceCheckout, WorkspaceOfferings, WorkspaceTargets } from './native-checkout.js';

/** One file's text, or why it is not read. */
export type CheckoutText = { readonly text: string } | { readonly unread: string };

/**
 * Each of `paths`' text, read by the addon on every core, in the order asked.
 *
 * Each path, relative to `root` or absolute, is read as the checkout under
 * `root` holds it: off the disk, or for a file a sparse checkout leaves out of
 * the working tree, its committed blob, read from git's objects. Where git
 * holds no blob for it either, as a `blob:none` clone leaves one, or the disk
 * refuses it, the reason; `undefined` where neither the disk nor git holds the
 * file.
 */
export function readTexts(paths: readonly string[], root: string): readonly (CheckoutText | undefined)[] {
  return scanner("reading files' texts").readTexts([...paths], root).map((read) => {
    if (read?.text != null) return { text: read.text };
    if (read?.unread != null) return { unread: read.unread };
    return undefined;
  });
}

/** One workspace member: its manifest's path and the text it holds. */
export interface WorkspaceMember {
  readonly path: string;
  readonly text: string;
}

/**
 * One workspace's checkout, read as git holds it: a directory or a file a
 * sparse checkout leaves out of the working tree is listed from git's index
 * and read from its blob, as a full checkout of the same commit lists and
 * reads it from the disk. The index is read once, for every question asked of
 * the same checkout.
 */
export interface WorkspaceCheckout {
  /**
   * Every manifest the root's `workspaces` field reaches, or, when the root
   * manifest names none, the `packages:` of a `pnpm-workspace.yaml` beside it,
   * with the text each holds, the root first. Entries are read as pnpm reads
   * them; `workspace_members.rs`, the list `variance index` publishes from,
   * owns that reading. A repository with no root manifest lists nothing.
   *
   * Throws, naming the file, where a manifest or a `pnpm-workspace.yaml` is
   * not readable, or a list is not one of globs.
   */
  members(): readonly WorkspaceMember[];
  /**
   * Whether the root lists any entry {@link WorkspaceCheckout.members} would
   * read. A list `members` refuses is still a declaration, so this answers yes
   * where it throws; an empty list and a `pnpm-workspace.yaml` of settings
   * alone declare nothing.
   */
  declares(): boolean;
  /**
   * What the members publish: each package's subpaths with the source behind
   * each, the `offered` fields of its manifest, and what could not be read.
   * Throws as {@link WorkspaceCheckout.members} does.
   */
  offerings(offered: readonly string[]): WorkspaceOfferings;
  /**
   * What an import between members is followed into, from the manifests alone.
   * Throws as {@link WorkspaceCheckout.members} does.
   */
  targets(): WorkspaceTargets;
  /**
   * Every look this checkout took at the disk since it was opened with
   * `observing`, or since the last call, each with what it answered: a
   * publication keeps them, so that a later keep asks the disk the same again
   * rather than read the manifests. A look answered from what a sparse
   * checkout leaves out is `unknown`, which no keep holds over. None where it
   * was not opened observing.
   */
  observed(): readonly CheckoutLook[];
}

/**
 * The checkout of the workspace at `root`. Nothing is read until it is asked;
 * `observing` notes every look it takes at the disk, for
 * {@link WorkspaceCheckout.observed}.
 */
export function openWorkspace(root: string, options: { readonly observing?: boolean } = {}): WorkspaceCheckout {
  const checkout: NativeWorkspaceCheckout = scanner('reading a workspace').openWorkspace(root, options.observing === true);
  return {
    members: () => {
      // bound: one row per workspace member the root lists, never per file.
      const listed = checkout.members();
      if (listed.refused != null) throw new Error(listed.refused);
      return listed.members;
    },
    declares: () => checkout.declares(),
    // bound: one row per workspace member and published subpath, never per file of the checkout.
    offerings: (offered) => checkout.offerings([...offered]),
    // bound: one row per workspace member and specifier it declares, never per file of the checkout.
    targets: () => checkout.targets(),
    // bound: one row per path the manifests and the member globs named, never per file of the checkout.
    observed: () => checkout.observed(),
  };
}

function scanner(doing: string): NativeScanner {
  const loaded = native();
  if (loaded === undefined) throw new Error(`${doing} needs the native scanner: ${nativeRefusal() ?? 'build the scanner again'}`);
  return loaded;
}
