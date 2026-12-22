/**
 * What the addon reads of a checkout as it holds it, a sparse checkout's
 * left-out files included: files' text, and a workspace's members and what they publish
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

/** What one workspace member publishes. */
export interface WorkspacePackage {
  readonly name: string;
  /** Its directory, absolute. */
  readonly dir: string;
  /** The offered manifest fields it writes, as JSON text. */
  readonly declared: string;
  /** Whether it writes any field a package is entered through: `exports`, `main`, `types` or `typings`. */
  readonly entry: boolean;
  /** Each subpath opened, and the source behind it, absolute. */
  readonly entrypoints: readonly { readonly subpath: string; readonly source: string }[];
  /** What was not read, as its name or its name and a subpath, and why. */
  readonly unreadable: readonly { readonly what: string; readonly why: string }[];
}

/** What an import between workspace members is followed into, each list in code-unit order. */
export interface WorkspaceTargets {
  /** Every name published. */
  readonly published: readonly string[];
  /** Every name with nothing written to enter it through. */
  readonly unentered: readonly string[];
  /** Every specifier a published manifest declares, as a package and a subpath. */
  readonly declared: readonly string[];
}

/** What a workspace's members publish, as `workspace_offerings.rs` reads their manifests. */
export interface WorkspaceOfferings {
  readonly packages: readonly WorkspacePackage[];
  readonly targets: WorkspaceTargets;
}

/** One workspace's checkout, as `workspace_members_napi.rs` holds it. */
export interface NativeWorkspaceCheckout {
  /** The members, listed and read as the checkout holds them, a sparse checkout's left-out files included. */
  members(): NativeWorkspaceMembers;
  /** Whether the root lists any entry `members` would read; `true` where it refuses the list. */
  declares(): boolean;
  /** What the members publish, with the `offered` fields each writes; throws where the member list is refused. */
  offerings(offered: string[]): WorkspaceOfferings;
  /** What an import between members is followed into, from the manifests alone; throws where the member list is refused. */
  targets(): WorkspaceTargets;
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
