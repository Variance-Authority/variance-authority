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
  /** Those of them a route loads: a page, a handler, or a layout around one. */
  readonly looseServed: number;
  /** The loose ends of the page asked, in code-unit order of path. */
  readonly looseEnds: readonly { readonly path: string; readonly folder: string; readonly served: boolean; readonly importers: readonly string[] }[];
  /** Every route under the directory asked. */
  readonly routed: number;
  /** The routes of the page asked, by address, then path. */
  readonly routes: readonly NativeOrientRoute[];
  /** Every page or handler under the directory asked whose path does not read as an address. */
  readonly unrouted: number;
  /** The first of them. */
  readonly unread: readonly string[];
  /** Every route a module under the directory asked declares in code whose address or page did not read. */
  readonly undeclared: number;
  /** The first of them, by module, then line. */
  readonly unreadRoutes: readonly NativeOrientUnreadRoute[];
  /** Each file asked about; `role` absent for one the map does not count. */
  readonly asked: readonly NativeOrientAsked[];
}

/** One file asked about: `OrientFileRole` in the addon. */
export interface NativeOrientAsked {
  readonly path: string;
  readonly role?: NativeOrientRole | null;
  readonly roots: readonly string[];
  /** Every route it serves: one by a file convention, any number by a route table. */
  readonly serves: number;
  /** The first of those routes, by address. */
  readonly routes: readonly NativeOrientRoute[];
  /** Every page it wraps as a layout. */
  readonly wraps: number;
  /** The first of those pages, by address. */
  readonly wrapped: readonly NativeOrientRoute[];
}

/** A route declared in code whose address or page did not read: `OrientUnreadRoute` in the addon. */
export interface NativeOrientUnreadRoute {
  /** The module that declares it. */
  readonly path: string;
  readonly line: number;
  /** Its address, when only its page did not read. */
  readonly address?: string | null;
  readonly why: string;
}

/** A page or a handler, and the address its path or a route table gives it: `OrientRoute` in the addon. */
export interface NativeOrientRoute {
  /** The URL pattern, its dynamic segments as the folders or the table spell them: `/search/[collection]`, `/users/:id`. */
  readonly address: string;
  readonly path: string;
  readonly kind: 'page' | 'handler';
  /** The parallel slot the page fills at its address, without `@`. */
  readonly slot?: string | null;
  /** Whether the page is shown over another while the address changes to this one. */
  readonly intercepts: boolean;
  /** The layouts that wrap it, outermost first. */
  readonly layouts: readonly string[];
  /** The convention it was read by, as a reader calls it: `Next.js`, `React Router`. */
  readonly convention: string;
  /** `file:line` of the code that declares it; absent where its path does. */
  readonly declared?: string | null;
}

/** What a counted file is for. */
export type NativeOrientRole = 'production' | 'test' | 'support' | 'loose end';

/** One folder of a package, standing for the files no listed folder below it holds: `OrientFolder` in the addon. */
export interface NativeOrientFolder {
  /** Its path below the package's directory, `''` for the package's own. */
  readonly folder: string;
  /** One above the highest layer among the folders it takes, reading folders that import each other in a circle in their main direction. */
  readonly layer: number;
  /** The folders of the same package it imports from, by position. */
  readonly takes: readonly number[];
  readonly counts: readonly { readonly role: string; readonly files: number }[];
  /** The folders directly below it, with files, that are not listed. */
  readonly unlisted: number;
}

/** One package as its folders: `OrientPackageFolders` in the addon. */
export interface NativeOrientPackageFolders {
  readonly package: string;
  readonly folders: readonly NativeOrientFolder[];
}
