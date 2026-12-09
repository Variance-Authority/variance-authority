/**
 * What the addon reads of a checkout as it holds it, a sparse checkout's
 * left-out files included: files' text, and a workspace's members
 * (`read_napi.rs`, `workspace_members_napi.rs`).
 */

/** One file's text, or why it is not read. */
export interface NativeCheckoutText {
  readonly text?: string | null;
  readonly unread?: string | null;
}

/** A workspace's members, as `workspace_members_napi.rs` reads them, or why its list is refused. */
export interface NativeWorkspaceMembers {
  /** Each member's manifest path and text, the root first. */
  readonly members: readonly { readonly path: string; readonly text: string }[];
  /** Why the list is refused, naming the file. */
  readonly refused?: string | null;
}

/** One workspace's checkout, as `workspace_members_napi.rs` holds it. */
export interface NativeWorkspaceCheckout {
  /** The members, listed and read as the checkout holds them, a sparse checkout's left-out files included. */
  members(): NativeWorkspaceMembers;
  /** Whether the root lists any entry `members` would read; `true` where it refuses the list. */
  declares(): boolean;
  /** Whether a file is at `path`, absolute under the root, on the disk or left out of it by a sparse checkout. */
  holds(path: string): boolean;
  /** The text of the file at `path`, or why a file it holds is not read; `null` where it holds none. */
  text(path: string): NativeCheckoutText | null;
  /** The files under `dir` that the glob `pattern` matches, relative to `dir`; throws why a directory cannot be listed. */
  files(dir: string, pattern: string): string[];
  /** Every look taken at the disk since the handle opened observing, or since the last call; none where it was not. */
  observed(): CheckoutLook[];
}

/** One look a checkout took at the disk, and what it answered, as `publication_inputs.rs` asks it again. */
export interface CheckoutLook {
  readonly path: string;
  /** `read`, `kind`, `names`, or `unknown` for an answer the disk cannot be asked again. */
  readonly look: string;
  /** What the look answered; absent where nothing was there. */
  readonly answer?: string | null;
}

/** The addon's reads of a checkout. */
export interface NativeCheckouts {
  /**
   * Each path's text, relative to `root` or absolute, as the checkout under `root` holds it, read in parallel, in the order asked:
   * as `readFileSync(path, 'utf8')` has it, a file a sparse checkout leaves out from its committed blob,
   * the reason where git holds no blob for it or the disk refuses it, and `null` where neither the disk nor git holds it.
   */
  readTexts(paths: string[], root: string): (NativeCheckoutText | null)[];
  /** The checkout of the workspace at `root`, a sparse checkout's left-out files included; git's index is read once per handle. */
  openWorkspace(root: string, observing?: boolean): NativeWorkspaceCheckout;
}
