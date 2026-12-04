import * as fs from 'node:fs';
import { dirname, join } from 'node:path';

// compass: variance-authority.acquisition.value-subject

/**
 * One look the reading of the manifests took at the disk, with what it saw.
 *
 * `read` is a file's text, `kind` what is at a path through links (`file`,
 * `directory`, or nothing), `names` a directory's names joined by NUL, and
 * `canonical` where a path resolves. `unknown` is a look nothing can repeat,
 * such as a glob that walks more than one directory. `answer` is absent when
 * nothing was there.
 */
export interface Observation {
  readonly path: string;
  readonly look: 'read' | 'kind' | 'names' | 'canonical' | 'unknown';
  readonly answer?: string;
}

let seen: Map<string, Observation> | undefined;

function note(path: string, look: Observation['look'], answer?: string): void {
  if (seen === undefined) return;
  const key = `${look}\0${path}`;
  if (!seen.has(key)) seen.set(key, answer === undefined ? { path, look } : { path, look, answer });
}

/**
 * `work`'s value, and every look it took at the disk through this module: what
 * a publication keeps so that a later keep asks the disk the same again rather
 * than read the manifests.
 */
export function observing<T>(work: () => T): readonly [T, readonly Observation[]] {
  const outer = seen;
  seen = new Map();
  try {
    const value = work();
    return [value, [...seen.values()]];
  } finally {
    seen = outer;
  }
}

/** What is at `path` through links, noted: nothing when it is not there, and `other` when the disk would not say. */
function kindOf(path: string): string | undefined {
  let kind: string | undefined;
  try {
    const found = fs.statSync(path, { throwIfNoEntry: false });
    kind = found === undefined ? undefined : found.isFile() ? 'file' : found.isDirectory() ? 'directory' : 'other';
  } catch {
    note(path, 'unknown');
    return 'other';
  }
  note(path, 'kind', kind);
  return kind;
}

/** Whether something is at `path`, as `fs.existsSync` answers: a path the disk would not stat is not there. */
export function existsSync(path: string): boolean {
  const kind = kindOf(path);
  return kind === 'file' || kind === 'directory' || (kind === 'other' && fs.existsSync(path));
}

export function isFile(path: string): boolean {
  return kindOf(path) === 'file';
}

export function readFileSync(path: string): string {
  try {
    const text = fs.readFileSync(path, 'utf8');
    note(path, 'read', text);
    return text;
  } catch (error) {
    note(path, 'read');
    throw error;
  }
}

export function readdirSync(path: string): string[] {
  try {
    const names = fs.readdirSync(path);
    note(path, 'names', names.join('\0'));
    return names;
  } catch (error) {
    note(path, 'names');
    throw error;
  }
}

export function realpathSync(path: string): string {
  try {
    const real = fs.realpathSync(path);
    note(path, 'canonical', real);
    return real;
  } catch (error) {
    note(path, 'canonical');
    throw error;
  }
}

/**
 * The files `pattern` matches under `cwd`. A pattern whose wildcards sit in
 * its last segment lists one directory, and the names in it are what a keep
 * compares; any other walks more, and nothing kept over it holds.
 */
export function globSync(pattern: string, options: { readonly cwd: string }): string[] {
  const base = dirname(pattern);
  if (/[*?[{]/.test(base)) note(join(options.cwd, pattern), 'unknown');
  else {
    const dir = join(options.cwd, base);
    try {
      note(dir, 'names', fs.readdirSync(dir).join('\0'));
    } catch {
      note(dir, 'names');
    }
  }
  return fs.globSync(pattern, { cwd: options.cwd });
}

/**
 * Notes what a member glob could match, git-ignored directories included: the
 * names in each directory a wildcard segment lists, and whether each directory
 * it reaches holds a manifest. A `**` walks to any depth, and nothing kept
 * over it holds.
 */
export function memberGlob(root: string, entry: string, names: readonly string[]): void {
  if (entry.includes('**')) return note(join(root, entry), 'unknown');
  let dirs = [root];
  for (const segment of entry.split('/').filter((part) => part !== '' && part !== '.')) {
    if (!/[*?[{!]/.test(segment)) {
      dirs = dirs.map((dir) => join(dir, segment));
      continue;
    }
    dirs = dirs.flatMap((dir) => {
      if (kindOf(dir) !== 'directory') return [];
      return readdirSync(dir)
        .map((child) => join(dir, child))
        .filter((child) => kindOf(child) === 'directory');
    });
  }
  for (const dir of dirs) for (const name of names) kindOf(join(dir, name));
}
