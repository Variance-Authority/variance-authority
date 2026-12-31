// compass: variance-authority.reach
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { Relations } from '@variance-authority/core/relate';
import { native } from '../addon.js';
import { readModule, type Read } from '../read.js';
import { valueExports } from '../value-exports.js';
import { resolvedImports } from './effects.js';

/** Where one file references what it imports, by the repository file each import lands on. */
export interface FileReferences {
  /**
   * Each reference to an imported binding: the file its import lands on, the
   * name taken (`default`, a namespace member, or `*` for a namespace used
   * whole), the 1-based line, and whether it runs when the file loads.
   */
  readonly references: readonly {
    readonly file: string;
    readonly name: string;
    readonly line: number;
    readonly load: boolean;
  }[];
  /** Every file a value import or re-export of it lands on, side effects included. */
  readonly imported: readonly string[];
  /**
   * The files it imports whatever it references of them, with why: `handed`, it
   * re-exports a name from the file, which its importers use, or `effect`, it
   * imports the file with no binding, `import './x'`. Both at once is `handed`.
   */
  readonly regardless: ReadonlyMap<string, 'handed' | 'effect'>;
  /** A `require`, an `import()` or an `import x = require()` no name traces. */
  readonly untraced: boolean;
  /**
   * Every value name the file exports, `default` included. Absent when an
   * `export *` leaves the set to another file, the file exports nothing as a
   * module does, it publishes through CommonJS, where what an importer's
   * `default` holds is not read, or its exports were not read.
   */
  readonly exports?: readonly string[];
}

/**
 * Where `file` references what it imports, each specifier landed on a file of
 * the checkout. A specifier that lands outside it is left out. Nothing when the
 * file cannot be read or parsed, or the addon is missing.
 */
export function importReferences(root: string, relations: Relations | undefined, file: string): FileReferences | undefined {
  const scanner = native();
  if (scanner?.moduleReferences === undefined) return undefined;
  let text: string;
  try {
    text = readFileSync(join(root, file), 'utf8');
  } catch {
    return undefined;
  }
  const found = scanner.moduleReferences(file, text);
  if (found === null) return undefined;
  const sources = found.sources;
  const landed = resolvedImports(root, relations, file, sources);
  if (landed === undefined) return undefined;
  // An absolute path lands outside the checkout, and `''` nowhere.
  const at = new Map(sources.flatMap((source, index) => {
    const target = landed[index];
    return target && !isAbsolute(target) ? [[source, target] as const] : [];
  }));
  const references = found.references.flatMap(({ source, name, line, load }) => {
    const target = at.get(source);
    return target === undefined ? [] : [{ file: target, name, line, load }];
  });
  const landing = (why: 'handed' | 'effect', from: readonly string[]) => from.flatMap((source) => {
    const target = at.get(source);
    return target === undefined ? [] : [[target, why] as const];
  });
  const exports = exportsOf(file, text);
  return {
    references,
    imported: [...new Set(at.values())],
    regardless: new Map([...landing('effect', found.effects), ...landing('handed', found.passed.map(({ source }) => source))]),
    untraced: found.untraced,
    ...(exports === undefined ? {} : { exports }),
  };
}

/** The value names `file` exports, or nothing when an `export *` leaves them to another file or it exports none. */
function exportsOf(file: string, text: string): readonly string[] | undefined {
  let read: Read;
  try {
    read = readModule(file, text);
  } catch {
    return undefined;
  }
  const values = valueExports(read);
  if (values.some((entry) => entry.exported === undefined || entry.assigned)) return undefined;
  const names = [...new Set(values.map(({ exported }) => exported!))];
  return names.length === 0 ? undefined : names;
}
