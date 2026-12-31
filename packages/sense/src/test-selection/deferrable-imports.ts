// compass: variance-authority.reach.crossings
/**
 * The imports only a module's top level uses, and the code each alone brings
 * in: `variance coverage --deferrable-imports`.
 *
 * A static import runs its target as the importer loads, whatever uses it. One
 * the top level uses is held there by the line that uses it, `memo(Chart)` or a
 * route table, and cannot be lazy until that line is deferred too. One a
 * function uses is left out: whether that function runs is another question. The record sizes the import by what
 * it alone brings into a test file, and the importer's text names the line.
 */

import type { Relations } from '@variance-authority/core/relate';
import { readDistillRecords } from './distill-native.js';
import { importReferences, type FileReferences } from './references.js';
import { unreadFiles } from './region-effects.js';

/** One import the top level of `file` holds. */
export interface DeferrableImport {
  readonly file: string;
  /** The file it lands on. */
  readonly imported: string;
  /** Each use, all of them at the top level: the name taken from `imported`, and the 1-based line in the checkout's text. */
  readonly uses: readonly { readonly name: string; readonly line: number }[];
  /** The lines only it brings in, in the test file where they are the most. Code another import brings in too is not counted. */
  readonly lines: number;
  /** The modules those lines are in. */
  readonly modules: number;
  /** The test files it brings code into. */
  readonly testFiles: number;
}

/** The imports, the most lines first. */
export interface DeferrableImports {
  /** At most as many as were asked for. */
  readonly imports: readonly DeferrableImport[];
  /** Whether a smaller one was left out. */
  readonly more: boolean;
  /** Each file whose text was not read, with why, among those whose import brings in more than the last one named. */
  readonly unread: readonly { readonly file: string; readonly why: string }[];
}

export interface DeferrableAsk {
  /**
   * Coverage records, each with its case index and the files every test of it
   * rests on: what those load runs without any import a test file makes.
   */
  readonly records: readonly { readonly record: Uint8Array; readonly harness: readonly string[] }[];
  /** The import graph of the checkout. */
  readonly relations: Relations;
  /** Only the imports of these files are named. Absent: every file's that is not a test file. */
  readonly scope?: ReadonlySet<string>;
  /** How many imports to name. */
  readonly limit: number;
}

/** How many sized imports are read from the addon at once. */
const PAGE = 64;

/** The largest imports of the records' modules that only the top level of their file uses. */
export function deferrableImports(root: string, { records, relations, scope, limit }: DeferrableAsk): DeferrableImports {
  const brings = readDistillRecords(records.map(({ record }) => record)).brings(relations, records.map(({ harness }) => harness));
  const imports: DeferrableImport[] = [];
  const unread = new Map<string, string>();
  const read = new Map<string, FileReferences | undefined>();
  // bound: one page is held at a time, and the reading stops at the first import past `limit`
  for (let from = 0, page = brings.brought(from, PAGE); page.length > 0; from += PAGE, page = brings.brought(from, PAGE)) {
    for (const { importer: file, imported, lines, modules, files } of page) {
      if (scope?.has(file) === false) continue;
      if (!read.has(file)) read.set(file, importReferences(root, relations, file));
      const found = read.get(file);
      if (found === undefined) {
        unread.set(file, 'its imports could not be read');
        continue;
      }
      const uses = found.references.filter((reference) => reference.file === imported);
      if (uses.length === 0 || uses.some(({ load }) => !load)) continue;
      // Loaded for its effect, or handed to whoever imports this file: no line here holds it. `distill` gives each a kind of its own, as it answers for every import.
      if (found.passed.includes(imported) || found.effects.includes(imported)) continue;
      if (imports.length === limit) return { imports, more: true, unread: unreadFiles(unread) };
      imports.push({ file, imported, uses: uses.map(({ name, line }) => ({ name, line })), lines, modules, testFiles: files });
    }
  }
  return { imports, more: false, unread: unreadFiles(unread) };
}
