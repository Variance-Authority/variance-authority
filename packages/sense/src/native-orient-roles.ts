// compass: variance-authority.reach.relations

/**
 * What the addon answers about each counted file's role, and the declarations
 * the roles start from: the types of `orient_map_roles_ask.rs`.
 */

/** The patterns the root config's `entrypoints` declares under one directory, as the fold reads them. */
export interface NativeOrientEntrypoint {
  readonly directory: string;
  readonly patterns: readonly string[];
}

/** A root the roles walk from: `OrientRoot` in the addon. */
export interface NativeOrientRoot {
  /** The package's name, or `directory: pattern` for one `entrypoints` declares. */
  readonly name: string;
  /** Who declared it, or `graph` for one computed from what its package never imports. */
  readonly from: 'manifest' | 'config' | 'graph';
  /** The files it starts at. */
  readonly starts: number;
  /** The files asked about that it reaches, itself included. */
  readonly files: number;
}

/** What each counted file is for, read from the code map's state: `orient_roles` in the addon. */
export interface NativeOrientRoles {
  /** Whether the roles were derived from the index as it stands now. */
  readonly current: boolean;
  /** The counted files under the directory asked. */
  readonly files: number;
  readonly counts: readonly { readonly role: NativeOrientRole; readonly files: number }[];
  /** The roots that reach a file under the directory asked, most files first. */
  readonly roots: readonly NativeOrientRoot[];
  /** Every loose end under the directory asked. */
  readonly loose: number;
  /** The loose ends of the page asked, in code-unit order of path. */
  readonly looseEnds: readonly { readonly path: string; readonly folder: string; readonly importers: readonly string[] }[];
  /** Each file asked about; `role` absent for one the map does not count. */
  readonly asked: readonly { readonly path: string; readonly role?: NativeOrientRole | null; readonly roots: readonly string[] }[];
}

/** What a counted file is for. */
export type NativeOrientRole = 'production' | 'test' | 'support' | 'loose end';
