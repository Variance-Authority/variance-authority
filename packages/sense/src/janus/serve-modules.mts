// compass: variance-authority.reach
/**
 * The module loader's half of a `variance janus` run: Node's ESM loader reads
 * source, and both loaders resolve, through their own bindings below `fs`, so
 * `serve-fs.cts` cannot reach an `import` of a served file. Preloaded through
 * `NODE_OPTIONS=--import`, these hooks run in the loading thread for `import`
 * and `require` both.
 *
 * Resolution is Node's, with the overlay over it. Where a path specifier lands
 * on a hidden file, Node cannot find it, or a deleted file comes before what
 * Node found, the specifier resolves to the first
 * candidate the overlaid `fs` holds — exactly for `import`, and with CommonJS's
 * extensions and `index` for `require` — so a deleted file is found and a
 * hidden one passed over as at the base. A specifier resolved otherwise — a
 * package's `main`, `exports` or `imports`, or a `#` specifier — is Node's
 * alone, so a deleted file it reaches is not found. The format is Node's too,
 * told from the base text it is handed.
 */

import { Module, registerHooks } from 'node:module';
import { statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import served from './served.cjs';

const { files, deleted, read } = served;

const fileOf = (url: string): string | undefined => (url.startsWith('file:') ? fileURLToPath(url) : undefined);

/** Node's error for a specifier it cannot find, for the loader that asked. */
const notFound = (specifier: string, required: boolean): Error =>
  Object.assign(new Error(`Cannot find module '${specifier}'`), { code: required ? 'MODULE_NOT_FOUND' : 'ERR_MODULE_NOT_FOUND' });

/** The path a path specifier names, or undefined for a bare specifier, or a relative one with no parent. */
function pathOf(specifier: string, parentURL: string | undefined): string | undefined {
  const relative = specifier.startsWith('./') || specifier.startsWith('../');
  const parent = parentURL === undefined ? undefined : fileOf(parentURL);
  // An absolute specifier needs no parent: an entry point, or a CommonJS module an ES module imports, resolves without one.
  return specifier.startsWith('file:') ? fileURLToPath(specifier) : isAbsolute(specifier) ? specifier : relative && parent !== undefined ? resolve(dirname(parent), specifier) : undefined;
}

/**
 * The file a path specifier names at the base: the first candidate the overlaid `fs` finds a file, exactly for `import`,
 * and with CommonJS's extensions and `index` for `require`. Undefined for a bare specifier, or a relative one with no parent.
 */
function baseFileAt(specifier: string, parentURL: string | undefined, required: boolean): string | undefined {
  const base = pathOf(specifier, parentURL);
  if (base === undefined) return undefined;
  const extensions = required ? Object.keys((Module as unknown as { _extensions: Record<string, unknown> })._extensions) : [];
  const candidates = [base, ...extensions.map((extension) => base + extension), ...extensions.map((extension) => join(base, `index${extension}`))];
  return candidates.find((file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true);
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
      const file = (error as { code?: string }).code?.endsWith('MODULE_NOT_FOUND') ? baseFileAt(specifier, context.parentURL, required) : undefined;
      if (file === undefined || !deleted.has(file)) throw error;
      return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    const file = fileOf(resolved.url);
    if (file === undefined) return resolved;
    if (files[file] !== null) {
      // A deleted file that comes earlier in Node's order than the one the disk gave is what the base resolved to.
      const base = pathOf(specifier, context.parentURL);
      if (base === undefined || ![...deleted].some((gone) => gone.startsWith(base))) return resolved;
      const earlier = baseFileAt(specifier, context.parentURL, required);
      return earlier !== undefined && earlier !== file && deleted.has(earlier) ? { url: pathToFileURL(earlier).href, shortCircuit: true } : resolved;
    }
    read(file);
    // A hidden file resolves to the next file the base would have found, such as a rename's base name, or as not found.
    const instead = baseFileAt(specifier, context.parentURL, required);
    if (instead === undefined) throw notFound(specifier, required);
    return { url: pathToFileURL(instead).href, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    const file = fileOf(url);
    const source = file === undefined ? undefined : files[file];
    if (file === undefined || source === undefined || source === null) return nextLoad(url, context);
    read(file);
    // Node gives the format, from the base text where it reads the source to tell, as for a typeless `.js`: its default
    // load takes a `source` in the context in place of the disk's, which the types do not declare.
    return { format: context.format ?? nextLoad(url, { ...context, source } as typeof context).format, source, shortCircuit: true };
  },
});
