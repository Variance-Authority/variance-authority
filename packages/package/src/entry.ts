/** Where an import between workspace packages lands, by what each package declares. */

/** The packages whose files an import between packages is followed into, by what each declares. */
export interface ImportTargets {
  /** Every package that is published, whether or not the entry it declares could be followed. */
  readonly published: ReadonlySet<string>;
  /**
   * The packages that declare no entry: named, and writing none of `exports`,
   * `main`, `types` or `typings`.
   *
   * Such a package is a folder and a boundary. Nothing is declared, so nothing
   * is listed from its files, and no import of one is deep: every consumer
   * imports the file it wants by path, and those imports are the package's
   * surface. `private: true` does not exclude one. It says the package is not
   * published, and other packages import its files either way.
   */
  readonly unentered: ReadonlySet<string>;
  /**
   * The specifiers each published manifest declares, as `requested` keys,
   * whether or not the reading could follow one to a source file: every subpath
   * `exports` names with a target, or the bare name `main`, `types` or `typings`
   * declares when there is no `exports`.
   *
   * A `null` target is Node's way of closing a subpath, so it declares nothing.
   * A pattern is not listed: every file one matches is opened, so a specifier it
   * matches and the reading did not open names a file that does not exist. An
   * `exports` that mixes subpaths with conditions declares nothing, since Node
   * refuses to load it.
   */
  readonly declared: ReadonlySet<string>;
}

/**
 * Where an import between packages lands, by its `requested` key: a specifier
 * an entry opens, a specifier the manifest declares and the reading could not
 * follow to a source file, a file past every declared entry, or a file of a
 * package that declares none. Nothing, for a package an import is not followed
 * into.
 */
export function landing(key: string, opened: ReadonlySet<string>, targets: ImportTargets): 'opened' | 'unfollowed' | 'deep' | 'byPath' | undefined {
  const named = key.slice(0, key.indexOf(' '));
  if (!targets.published.has(named) && !targets.unentered.has(named)) return undefined;
  if (opened.has(key)) return 'opened';
  if (targets.unentered.has(named)) return 'byPath';
  return targets.declared.has(key) ? 'unfollowed' : 'deep';
}
