/**
 * Which of some directories a file is under, for a reader without the addon.
 *
 * The rule is `nearest` in `native/src/package_owners.rs`, which says the
 * package of a path; `native/src/nearest-directory-cases.json` holds the two
 * to one answer.
 */

// compass: variance-authority.reach

/** The directory of `directories` nearest above a file, as it was given; the root is `.` or nothing. Paths are from the checkout's root. */
export function nearestDirectory(directories: readonly string[]): (file: string) => string | undefined {
  const given = new Map(directories.map((directory) => [directory === '.' ? '' : directory, directory]));
  const above = new Map<string, string | undefined>();
  const under = (directory: string): string | undefined => {
    if (above.has(directory)) return above.get(directory);
    const found = given.get(directory) ?? (directory === '' ? undefined : under(parent(directory)));
    above.set(directory, found);
    return found;
  };
  return (file) => under(parent(file));
}

function parent(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf('/'), 0));
}
