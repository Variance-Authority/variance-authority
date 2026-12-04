// compass: variance-authority.reach.source-scan

import { native, nativeRefusal } from './addon.js';
import type { NativeScanner, NativeWorkspaceCheckout } from './native.js';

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
   * with the text each holds. The list is the addon's `workspace_members.rs`,
   * the one `variance index` publishes from, so the two never disagree.
   *
   * An entry names directories, and the member is the manifest inside each
   * one: `packages/*` is read as `packages/*\/package.json`, as pnpm's
   * `normalizePatterns` rewrites every entry, negated or not. So a directory
   * that is a symbolic link is a member when its manifest is, and a wildcard
   * does not match a name that starts with a dot — `packages/**` stays out of
   * `.next` and `.turbo`, while an entry that spells `packages/.internal` out
   * reads it. A negated entry is rewritten the same way, so `!packages/a`
   * leaves out the manifest in `packages/a` and nothing under it, and it
   * applies to every other entry wherever it is written, its wildcard matching
   * names that start with a dot as well.
   *
   * Entries are read in the order they are written, and the directories one
   * entry matches in code-unit order. A directory two entries reach — twice by
   * name, or once by name and once through a link — is one member, listed
   * where it was first reached.
   *
   * The root is a member whatever the list says, and it is listed first, as
   * pnpm (`includeRoot`) and yarn berry read it: what is published is the
   * question, and `npm publish` at the root publishes it. A repository with no
   * `workspaces` at all, or an empty one, is one package; one with no root
   * manifest lists nothing, which is an answer rather than an error.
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
  /** Whether a file is at `path`, absolute under the root: on the disk, or left out of it by a sparse checkout. */
  holds(path: string): boolean;
}

/** The checkout of the workspace at `root`. Nothing is read until it is asked. */
export function openWorkspace(root: string): WorkspaceCheckout {
  const checkout: NativeWorkspaceCheckout = scanner('reading a workspace').openWorkspace(root);
  return {
    members: () => {
      const listed = checkout.members();
      if (listed.refused != null) throw new Error(listed.refused);
      return listed.members;
    },
    declares: () => checkout.declares(),
    holds: (path) => checkout.holds(path),
  };
}

function scanner(doing: string): NativeScanner {
  const loaded = native();
  if (loaded === undefined) throw new Error(`${doing} needs the native scanner: ${nativeRefusal() ?? 'build the scanner again'}`);
  return loaded;
}
