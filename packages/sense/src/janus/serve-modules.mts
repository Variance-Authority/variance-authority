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
 * checkout deleted when it names one by path — exactly for `import`, and with
 * CommonJS's extensions and `index` for `require`. A deleted file reached
 * otherwise — a package's `main`, `exports` or `imports`, or a `#` specifier —
 * is not found, as it is on the disk.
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
  const relative = specifier.startsWith('./') || specifier.startsWith('../');
  const parent = parentURL === undefined ? undefined : fileOf(parentURL);
  // An absolute specifier needs no parent: an entry point, or a CommonJS module an ES module imports, resolves without one.
  const base = specifier.startsWith('file:') ? fileURLToPath(specifier) : isAbsolute(specifier) ? specifier : relative && parent !== undefined ? resolve(dirname(parent), specifier) : undefined;
  if (base === undefined) return undefined;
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

// A CommonJS module an ES module imports is resolved again by the CommonJS loader with the hooks skipped, by the filename the resolve hook gave;
// that second resolution stats below `fs`, so it is answered here for a deleted file.
const internals = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
const resolveFilename = internals._resolveFilename;
internals._resolveFilename = function (request, ...rest) {
  return isAbsolute(request) && deleted.has(request) ? request : resolveFilename.call(this, request, ...rest);
};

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
    // A hidden file resolves as not found, unless a deleted file answers the same specifier, as a rename's base name does.
    const instead = deletedAt(specifier, context.parentURL, required);
    if (instead === undefined) throw notFound(specifier, required);
    return { url: pathToFileURL(instead).href, format: formatOf(instead), shortCircuit: true };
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
