/**
 * Which reader a lockfile gets, and what it means when none of them fits.
 *
 * Dispatch is by file name, then by content where one name covers two formats.
 * Nothing here sniffs: a project has exactly one of these files, its name says
 * which package manager wrote it, and guessing a format from a body that failed
 * to parse as its own would be a way to produce a confident wrong answer out of
 * a broken file.
 */

import { dirname, join } from 'node:path';
import { native, nativeRefusal } from '../addon.js';
import type { Lockfile } from './lockfile.js';

/**
 * The lockfile names this reads, in the order a caller should look for them.
 *
 * A repository with two of them has switched managers and not finished; the
 * first found wins, and the tie is broken the way the managers themselves break
 * it — the one whose own manager would refuse to ignore it.
 */
export const LOCKFILES = ['pnpm-lock.yaml', 'yarn.lock', 'package-lock.json', 'npm-shrinkwrap.json'] as const;

/**
 * The lockfiles that answer for an install at `folder`: those of the nearest
 * folder, from it up, where `has` finds any, in the order of {@link LOCKFILES}.
 * Two in one folder are both given, since nothing says which manager installed.
 */
export function lockfilesNear(folder: string, has: (path: string) => boolean): readonly string[] {
  for (let at = folder; ; at = dirname(at)) {
    const found = LOCKFILES.map((name) => join(at, name)).filter(has);
    if (found.length > 0 || dirname(at) === at) return found;
  }
}

/**
 * Read one lockfile's text. Throws {@link Unreadable} with a sentence naming
 * what stopped it.
 *
 * `fileName` may be a path; only its last segment is read.
 */
export function readLockfile(fileName: string, text: string): Lockfile {
  const { readInstallLockfile } = installReader();
  try {
    const { format, identities, dependencies } = readInstallLockfile(fileName, text);
    return {
      format,
      identities: new Map(identities),
      dependencies: new Map(dependencies.map(([name, ...on]) => [name, on])),
    };
  } catch (error) {
    throw new Unreadable(error instanceof Error ? error.message : String(error));
  }
}

export class Unreadable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Unreadable';
  }
}

/** Compare one checkout's install against the contents at any number of earlier points. */
export function compareInstallTo(name: string, text: string): { changed(before: string): readonly string[] } {
  return installReader().compareInstallTo(name, text);
}

export interface NativeInstall {
  compareInstallTo(name: string, text: string): { changed(before: string): readonly string[] };
  readInstallLockfile(file: string, text: string): {
    readonly format: string;
    readonly identities: readonly (readonly [string, string])[];
    readonly dependencies: readonly (readonly [string, ...string[]])[];
  };
  lockPackageName(descriptor: string): string;
  changedLockPackages(before: readonly (readonly [string, string])[], after: readonly (readonly [string, string])[], mixed: boolean): string[];
  installedManifestMoved(before?: string, after?: string): boolean;
}

export function installReader(): NativeInstall {
  const addon = native();
  if (addon?.readInstallLockfile === undefined) {
    throw new Error(`reading installs requires the Sense native addon: ${nativeRefusal() ?? 'it lacks the install reader'}`);
  }
  return addon;
}
