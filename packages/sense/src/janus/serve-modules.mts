// compass: variance-authority.reach
/**
 * The module loader's half of a `variance janus` run: Node's ESM loader reads
 * source, and both loaders resolve, through their own bindings below `fs`, so
 * `serve-fs.cts` cannot reach an `import` of a served file. Preloaded through
 * `NODE_OPTIONS=--import`, these hooks run in the loading thread for `import`
 * and `require` both.
 *
 * Resolution is Node's, with the overlay over it: a hidden file resolves as not
 * found, and a specifier Node cannot resolve resolves to a served file the
 * checkout deleted when it names one, as Node would have named it on the disk.
 */

import { findPackageJSON, Module, registerHooks, type ModuleFormat } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import served from './served.cjs';

const { files, deleted, read } = served;

const fileOf = (url: string): string | undefined => (url.startsWith('file:') ? fileURLToPath(url) : undefined);

/** Node's error for a specifier it cannot find, for the loader that asked. */
const notFound = (specifier: string, required: boolean): Error =>
  Object.assign(new Error(`Cannot find module '${specifier}'`), { code: required ? 'MODULE_NOT_FOUND' : 'ERR_MODULE_NOT_FOUND' });

/** The deleted file a relative or absolute specifier names: exactly for `import`, and with CommonJS's extensions and `index` for `require`. */
function deletedAt(specifier: string, parentURL: string | undefined, required: boolean): string | undefined {
  const local = specifier.startsWith('./') || specifier.startsWith('../') || isAbsolute(specifier) || specifier.startsWith('file:');
  const parent = parentURL === undefined ? undefined : fileOf(parentURL);
  if (!local || parent === undefined) return undefined;
  const base = specifier.startsWith('file:') ? fileURLToPath(specifier) : resolve(dirname(parent), specifier);
  const extensions = required ? Object.keys((Module as unknown as { _extensions: Record<string, unknown> })._extensions) : [];
  const candidates = [base, ...extensions.map((extension) => base + extension), ...extensions.map((extension) => join(base, `index${extension}`))];
  return candidates.find((file) => deleted.has(file));
}

/** The format Node gives a file by its extension and its package's `type`, for a file it cannot read. */
function formatOf(file: string): ModuleFormat {
  const extension = extname(file);
  if (extension === '.mjs' || extension === '.mts') return extension === '.mjs' ? 'module' : 'module-typescript';
  if (extension === '.cjs' || extension === '.cts') return extension === '.cjs' ? 'commonjs' : 'commonjs-typescript';
  if (extension === '.json') return 'json';
  // Asked of the folder, since `findPackageJSON` resolves what it is given; with no manifest above, Node 24 answers the folder itself.
  const manifest = findPackageJSON(new URL('./', pathToFileURL(file)));
  const type = manifest?.endsWith('package.json') === true && (JSON.parse(readFileSync(manifest, 'utf8')) as { type?: string }).type === 'module' ? 'module' : 'commonjs';
  return extension === '.ts' ? `${type}-typescript` : type;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const required = context.conditions.includes('require');
    let resolved;
    try {
      resolved = nextResolve(specifier, context);
    } catch (error) {
      const file = (error as { code?: string }).code?.endsWith('MODULE_NOT_FOUND') ? deletedAt(specifier, context.parentURL, required) : undefined;
      if (file === undefined) throw error;
      return { url: pathToFileURL(file).href, format: formatOf(file), shortCircuit: true };
    }
    const file = fileOf(resolved.url);
    if (file === undefined || files[file] !== null) return resolved;
    read(file);
    throw notFound(specifier, required);
  },
  load(url, context, nextLoad) {
    const file = fileOf(url);
    const source = file === undefined ? undefined : files[file];
    if (file === undefined || source === undefined || source === null) return nextLoad(url, context);
    read(file);
    const format = context.format ?? (deleted.has(file) ? formatOf(file) : nextLoad(url, context).format);
    return { format, source, shortCircuit: true };
  },
});
