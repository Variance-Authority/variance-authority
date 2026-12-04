import * as fs from 'node:fs';
import { dirname, join } from 'node:path';

// compass: variance-authority.report.agent-surface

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

function kindOf(path: string): string | undefined {
  const found = fs.statSync(path, { throwIfNoEntry: false });
  return found === undefined ? undefined : found.isFile() ? 'file' : found.isDirectory() ? 'directory' : 'other';
}

export function existsSync(path: string): boolean {
  const kind = seen === undefined ? undefined : kindOf(path);
  note(path, 'kind', kind);
  return seen === undefined ? fs.existsSync(path) : kind !== undefined;
}

export function isFile(path: string): boolean {
  const kind = kindOf(path);
  note(path, 'kind', kind);
  return kind === 'file';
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
