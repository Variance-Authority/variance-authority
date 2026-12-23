// compass: variance-authority/runtime/attention
import type { FileReferences } from '@variance-authority/sense/narrowing';
import type { NativeDistillPlaces, NativeDistillRegion } from '@variance-authority/sense/distill';
import type { ImportReach } from './own.js';

/**
 * Where a used file references an import no case of the test file ran, read
 * against the regions the record keeps for the file.
 *
 * `never`: it references none of the import's names. `effect`: it imports the
 * module with no binding, `import './x'`, so loading it is the point. `load`: a
 * reference runs when the file loads, the first one named, or sits in a
 * function some case ran while the file loaded, which the case index keeps
 * without naming the case. `handed`: it re-exports a name
 * from the import, so the use is its importers'. `ran`: a case of the test
 * file ran a function that references it, so the import was needed and nothing
 * called into it. `functions`: it is referenced only in functions no case of
 * the test file ran; each names its region, its first line and how many test
 * files called it, `ran` how many ran any of them, `loading` how many load the
 * file. `unmeasured`: a reference sits on a line, `line`, no region the record
 * keeps holds, or the file has a `require` or `import()` no name traces and no
 * reference.
 *
 * Precedence, with references: `load`, `handed`, `ran`, `unmeasured`,
 * `functions`. Without: `handed`, `effect`, `unmeasured`, `never`. A crossing
 * made while the module loaded is not a call, as the file reading counts entry.
 */
export type ImportCharge =
  | { readonly kind: 'never' }
  | { readonly kind: 'effect' }
  | { readonly kind: 'load'; readonly line: number; readonly name: string }
  | { readonly kind: 'handed' }
  | { readonly kind: 'ran'; readonly functions: readonly { readonly name: string; readonly line: number }[] }
  | {
    readonly kind: 'functions';
    readonly functions: readonly { readonly name: string; readonly line: number; readonly ran: number }[];
    readonly ran: number;
    readonly loading: number;
  }
  | { readonly kind: 'unmeasured'; readonly line?: number };

/** What an import is charged from. */
export interface ChargeInput {
  /** Where a file references what it imports. */
  readonly references: (file: string) => FileReferences | undefined;
  /** How many test files load a file: its coverage row's loaders. */
  readonly loading: (file: string) => number;
  /** The regions the record keeps for a file that `lines` of it are placed in, read against the test file's cases. */
  readonly places: (file: string, lines: readonly number[]) => NativeDistillPlaces;
}

type Block = NativeDistillRegion;
type Reference = FileReferences['references'][number];

/**
 * The charge of each import `importer` → `imported`, read once per import
 * however many modules it owns. Nothing when the importer's text was not
 * read, or the import does not land on `imported` by any specifier the
 * reader resolved.
 */
export function chargesOf(input: ChargeInput): (importer: string, imported: string) => ImportCharge | undefined {
  const read = new Map<string, FileReferences | undefined>();
  const charged = new Map<string, ImportCharge | undefined>();
  const used = new Map<string, ReturnType<typeof usesOf>>();

  const referencesOf = (file: string) => {
    if (!read.has(file)) read.set(file, input.references(file));
    return read.get(file);
  };

  /** What an importer says of the files it imports, by file, and the regions its references are placed in: read once, however many of its imports are charged. */
  const usesOf = (importer: string, { references, passed, effects, imported }: FileReferences) => {
    const to = new Map<string, Reference[]>();
    for (const reference of references) {
      const held = to.get(reference.file);
      if (held === undefined) to.set(reference.file, [reference]);
      else held.push(reference);
    }
    const lines = [...new Set(references.map(({ line }) => line))];
    const { regions, on } = lines.length === 0 ? { regions: [], on: [] } : input.places(importer, lines);
    return {
      to,
      at: new Map(lines.map((line, at) => [line, on[at]!.map((place) => regions[place]!)])),
      passed: new Set(passed),
      effects: new Set(effects),
      imported: new Set(imported),
    };
  };

  const charge = (importer: string, imported: string): ImportCharge | undefined => {
    const found = referencesOf(importer);
    if (found === undefined) return undefined;
    if (!used.has(importer)) used.set(importer, usesOf(importer, found));
    const uses = used.get(importer)!;
    const references = uses.to.get(imported) ?? [];
    if (references.length === 0) {
      if (uses.passed.has(imported)) return { kind: 'handed' };
      if (uses.effects.has(imported)) return { kind: 'effect' };
      if (found.untraced) return { kind: 'unmeasured' };
      return uses.imported.has(imported) ? { kind: 'never' } : undefined;
    }
    const load = references.find((reference) => reference.load);

    const regions = new Map<Block, Reference>();
    let unmeasured: number | undefined;
    const placed = new Set<number>();
    for (const reference of references) {
      // A line's first use stands for it: a bundled module holds thousands on one.
      if (placed.has(reference.line)) continue;
      placed.add(reference.line);
      const at = uses.at.get(reference.line)!;
      if (at.length === 0) unmeasured ??= reference.line;
      for (const block of at) if (!regions.has(block)) regions.set(block, reference);
    }
    const named = (block: Block) => ({ name: block.name || block.path, line: block.startLine });
    const ran = [...regions.keys()].filter((block) => block.ran);
    if (load !== undefined) return { kind: 'load', line: load.line, name: load.name };
    // The case index names no case for a run at load, so any test file's reads as this one's: a load is never mocked.
    const atLoad = [...regions].find(([block]) => block.loaded);
    if (atLoad !== undefined) return { kind: 'load', line: atLoad[1].line, name: atLoad[1].name };
    if (uses.passed.has(imported)) return { kind: 'handed' };
    if (ran.length > 0) return { kind: 'ran', functions: ran.map(named) };
    if (unmeasured !== undefined) return { kind: 'unmeasured', line: unmeasured };
    const union = new Set<number>();
    const functions = [...regions.keys()].map((block) => {
      for (const file of block.called) union.add(file);
      return { ...named(block), ran: block.called.length };
    });
    return { kind: 'functions', functions, ran: union.size, loading: input.loading(importer) };
  };

  return (importer, imported) => {
    const key = `${importer}\0${imported}`;
    if (!charged.has(key)) charged.set(key, charge(importer, imported));
    return charged.get(key);
  };
}

/**
 * One line that says what the test file `file` can do about an import, by its
 * reach. A mock is proposed by the module it replaces and the importer it stops
 * loading it, in no runner's words: how to write it is the file's runner's, and
 * the reader's. It names every value `exports` holds for a stand-in, since the
 * mock replaces the module for every file the test loads; a function can be
 * called, constructed, extended and read. An automock requires the module to
 * read its shape, which is the load the mock is there to stop. One is proposed
 * only where the importer reads none of the import, or reads it only in
 * functions no case of the test file ran: a stand-in read at load is used at
 * load or kept for a case, and one a case runs, or the importer hands on,
 * changes what the case does. None is proposed where what the module exports
 * is not known. Absent when nothing is.
 */
export function reachLine(
  file: string,
  { importer, imported, reach, charge, exports }: {
    importer: string;
    imported: string;
    reach: ImportReach;
    charge?: ImportCharge;
    exports?: readonly string[];
  },
): string | undefined {
  switch (reach) {
    case 'test':
      // Deleting is the fix only when the file reads nothing it imports; otherwise the line under it says where it does.
      return `error: ${file} imports ${imported}, and none of its cases enters what that loads` +
        (charge?.kind === 'never' ? ': delete the import.' : '.');
    case 'subject':
      if (exports === undefined) return undefined;
      if (charge?.kind !== 'never' && charge?.kind !== 'functions') return undefined;
      return `Or mock ${imported} in this file, so ${importer} does not load it: ` +
        `stand a function in for each value it exports (${exports.join(', ')}); ` +
        'an automock loads the module to read its shape.';
    case 'beyond':
      return `warning: this file does not import ${importer}; mocking ${imported} here would tie it to code it does not know: ` +
        `fix it in ${importer}.`;
  }
}

/** One line that says where the importer references the import, and what to change. */
export function chargeLine(importer: string, imported: string, charge: ImportCharge): string {
  const at = (functions: readonly { readonly name: string; readonly line: number }[]) =>
    functions.map(({ name, line }) => `${name} (line ${line})`).join(', ');
  switch (charge.kind) {
    case 'never':
      return `${importer} reads nothing it imports from ${imported}: delete the import, unless loading ${imported} is the point.`;
    case 'effect':
      return `${importer} imports ${imported} only to load it: ` +
        "if this file's cases need nothing it sets up, import it where that is needed.";
    case 'load':
      return `${importer} reads ${charge.name} from ${imported} at line ${charge.line} when it loads: ` +
        'move that reference into the function that needs it.';
    case 'handed':
      return `${importer} re-exports what it imports from ${imported}, so its importers use it: ` +
        `import past ${importer} where they do.`;
    case 'ran':
      return `A case ran ${at(charge.functions)}, which ${charge.functions.length === 1 ? 'reads' : 'read'} ${imported} ` +
        'and calls nothing in it: make that reference lazy.';
    case 'functions':
      return `${importer} reads ${imported} only in ${at(charge.functions)}, which no case of this file ran; ` +
        `${charge.ran} of ${charge.loading} test file(s) that load ${importer} run one: ` +
        `move them out of ${importer}, or import ${imported} lazily inside them.`;
    case 'unmeasured':
      return charge.line === undefined
        ? `${importer} has a \`require\` or \`import()\` no name traces, so where it reads ${imported} is unmeasured.`
        : `${importer} reads ${imported} at line ${charge.line}, where the record keeps no region: unmeasured.`;
  }
}
