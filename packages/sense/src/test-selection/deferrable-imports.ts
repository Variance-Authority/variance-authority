// compass: variance-authority.reach.crossings
/**
 * The imports only a module's top level uses, and the code each alone brings
 * in: `variance coverage --deferrable-imports`.
 *
 * A static import runs its target as the importer loads, whatever uses it. One
 * that some function uses can move into that function; one the top level uses
 * is held there by the line that uses it, `memo(Chart)` or a route table, and
 * stays until that line is deferred too. The record sizes the import by what
 * it alone brings into a test file, and the importer's text names the line.
 */

import type { Relations } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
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
  readonly imports: readonly DeferrableImport[];
  /** Each file whose imports bring code in and whose text was not read, with why. */
  readonly unread: readonly { readonly file: string; readonly why: string }[];
}

export interface DeferrableAsk {
  /** Coverage records, each with its case index. */
  readonly records: readonly Uint8Array[];
  /** The import graph of the checkout. */
  readonly relations: Relations;
  /** Only the imports of these files are named. Absent: every file's that is not a test file. */
  readonly scope?: ReadonlySet<string>;
  /** The files every test rests on. What they load runs without any import a test file makes. */
  readonly harness: readonly string[];
}

/** Each import of the records' modules that only the top level of its file uses. */
export function deferrableImports(root: string, { records, relations, scope, harness }: DeferrableAsk): DeferrableImports {
  const { names, importer, imported, lines, modules, files } = readDistillRecords(records).brings(relations, harness);
  const imports: DeferrableImport[] = [];
  const unread = new Map<string, string>();
  const read = new Map<number, FileReferences | undefined>();
  for (const [at, from] of importer.entries()) {
    const file = names[from]!;
    if (scope?.has(file) === false) continue;
    if (!read.has(from)) read.set(from, importReferences(root, relations, file));
    const found = read.get(from);
    if (found === undefined) {
      unread.set(file, 'its imports could not be read');
      continue;
    }
    const target = names[imported[at]!]!;
    const uses = found.references.filter((reference) => reference.file === target);
    if (uses.length === 0 || uses.some(({ load }) => !load)) continue;
    // Loaded for its effect, or handed to whoever imports this file: no line here holds it.
    if (found.passed.includes(target) || found.effects.includes(target)) continue;
    imports.push({
      file,
      imported: target,
      uses: uses.map(({ name, line }) => ({ name, line })),
      lines: lines[at]!,
      modules: modules[at]!,
      testFiles: files[at]!,
    });
  }
  imports.sort((left, right) =>
    right.lines - left.lines || right.testFiles - left.testFiles || codeUnitOrder(left.file, right.file) || codeUnitOrder(left.imported, right.imported));
  return { imports, unread: unreadFiles(unread) };
}
