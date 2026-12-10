// compass: variance-authority.adjudication

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const INSTALL = "Install sharp's binary for this platform (see sharp's installation guide)";

/**
 * The advice `sharpLoadAdvice` gives for sharp's load error `error`, with sharp
 * resolved from the file `from`.
 */
export function adviceFor(error: unknown, from: string): string {
  const mismatch = libvipsMismatch(error, from);
  if (mismatch === undefined) return INSTALL;
  return (
    `sharp ${mismatch.sharp} expects ${mismatch.libvips} ${mismatch.pinned}, and ${mismatch.found} ` +
    `was found at ${mismatch.at}, beside sharp's binary, where the binary opens it: another sharp in the ` +
    `dependency tree most likely put it there. Keep one sharp version in the tree, with \`resolutions\` ` +
    `(yarn), \`overrides\` (npm) or \`pnpm.overrides\` (pnpm) set to "^${mismatch.sharp}"`
  );
}

interface Mismatch {
  readonly sharp: string;
  readonly libvips: string;
  readonly pinned: string;
  readonly found: string;
  readonly at: string;
}

/**
 * Only a failure to open libvips is a mismatch's to explain, and sharp's own
 * message names the runtime it chose (`using the linux-x64 runtime`). The binary
 * opens libvips from the package folder beside its own first (its first rpath).
 */
function libvipsMismatch(error: unknown, from: string): Mismatch | undefined {
  try {
    const text = error instanceof Error ? error.message : String(error);
    const platform = /using the (\S+) runtime/.exec(text)?.[1];
    if (platform === undefined || !text.includes('libvips-cpp')) return undefined;
    const sharpEntry = createRequire(from).resolve('sharp');
    const sharpRoot = packageRoot(sharpEntry, 'sharp');
    if (sharpRoot === undefined) return undefined;
    const sharp = readJson(join(sharpRoot, 'package.json'));
    const libvips = `@img/sharp-libvips-${platform}`;
    const pinned = sharp.optionalDependencies?.[libvips];
    if (typeof pinned !== 'string' || typeof sharp.version !== 'string') return undefined;
    const binary = createRequire(sharpEntry).resolve(`@img/sharp-${platform}/package`);
    const at = join(dirname(binary), '..', `sharp-libvips-${platform}`);
    const found = existsSync(join(at, 'package.json')) ? readJson(join(at, 'package.json')).version : undefined;
    if (typeof found !== 'string' || found === pinned) return undefined;
    return { sharp: sharp.version, libvips, pinned, found, at };
  } catch {
    return undefined;
  }
}

/** The folder of the package named `name` that holds `file`. */
function packageRoot(file: string, name: string): string | undefined {
  for (let at = dirname(file); at !== dirname(at); at = dirname(at)) {
    const manifest = join(at, 'package.json');
    if (existsSync(manifest) && readJson(manifest).name === name) return at;
  }
  return undefined;
}

function readJson(path: string): {
  name?: unknown;
  version?: unknown;
  optionalDependencies?: Record<string, unknown>;
} {
  return JSON.parse(readFileSync(path, 'utf8')) as never;
}
