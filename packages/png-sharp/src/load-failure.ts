// compass: variance-authority.retention

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const INSTALL = "Install sharp's binary for this platform (see sharp's installation guide)";

/**
 * What to do when sharp did not load, read from the packages installed and
 * never by loading them, so it answers on the machine where loading failed.
 *
 * sharp pins the libvips package its binary was built against, and the binary
 * opens the first libvips package on paths relative to its own folder, not
 * through Node's resolution. A second sharp elsewhere in the tree can leave its
 * own libvips nearer, and the binary then opens a library it cannot link. When
 * the libvips that resolves from the binary is not the one sharp pins, the
 * advice names both versions and the fix: one sharp version in the tree.
 * Otherwise it is sharp's own install advice.
 *
 * This module imports nothing that loads sharp, so a caller whose import of
 * `@variance-authority/png-sharp` failed can still import it.
 *
 * @param options.from - The file sharp is resolved from; this package's own by default.
 * @param options.platform - sharp's platform name, such as `linux-x64` or `linuxmusl-x64`; this machine's by default.
 */
export function sharpLoadAdvice(options: { from?: string; platform?: string } = {}): string {
  const platform = options.platform ?? runtimePlatform();
  const mismatch = libvipsMismatch(options.from ?? fileURLToPath(import.meta.url), platform);
  if (mismatch === undefined) return INSTALL;
  return (
    `sharp ${mismatch.sharp} expects @img/sharp-libvips-${platform} ${mismatch.pinned}, and ` +
    `${mismatch.found} was found at ${mismatch.at}, where its binary looks first: another sharp in the ` +
    `dependency tree most likely put it there. Keep one sharp version in the tree, with \`resolutions\` ` +
    `(yarn) or \`overrides\` (npm, pnpm) set to "^${mismatch.sharp}"`
  );
}

interface Mismatch {
  readonly sharp: string;
  readonly pinned: string;
  readonly found: string;
  readonly at: string;
}

function libvipsMismatch(from: string, platform: string): Mismatch | undefined {
  try {
    const sharpEntry = createRequire(from).resolve('sharp');
    const sharpRoot = packageRoot(sharpEntry, 'sharp');
    if (sharpRoot === undefined) return undefined;
    const sharp = readJson(join(sharpRoot, 'package.json'));
    const libvips = `@img/sharp-libvips-${platform}`;
    const pinned = sharp.optionalDependencies?.[libvips];
    if (typeof pinned !== 'string' || typeof sharp.version !== 'string') return undefined;
    const binary = createRequire(sharpEntry).resolve(`@img/sharp-${platform}/package`);
    const found = createRequire(binary).resolve(`${libvips}/package`);
    const version = readJson(found).version;
    if (typeof version !== 'string' || version === pinned) return undefined;
    return { sharp: sharp.version, pinned, found: version, at: dirname(found) };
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

function readJson(path: string): { name?: unknown; version?: unknown; optionalDependencies?: Record<string, unknown> } {
  return JSON.parse(readFileSync(path, 'utf8')) as never;
}

/** sharp's own name for this machine: the platform, `musl` where glibc is absent, and the architecture. */
function runtimePlatform(): string {
  const report = process.report?.getReport() as { header?: { glibcVersionRuntime?: string } } | undefined;
  const header = report?.header;
  const libc = process.platform === 'linux' && header?.glibcVersionRuntime === undefined ? 'musl' : '';
  return `${process.platform}${libc}-${process.arch}`;
}
