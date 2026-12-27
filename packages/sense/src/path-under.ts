// compass: variance-authority.reach

/** Whether `path` is `term` or sits under it on a `/` boundary. */
export function under(path: string, term: string): boolean {
  const bare = term.endsWith('/') ? term.slice(0, -1) : term;
  return path === bare || path.startsWith(`${bare}/`);
}
