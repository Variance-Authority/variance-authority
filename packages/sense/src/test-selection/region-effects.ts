// compass: variance-authority.reach
/**
 * What each function of the asked files does that no test can see from
 * outside it, read by the addon (`native/src/region_effects.rs`) from the
 * text the record of its regions was cut from, so what a function does and
 * the row that names it come from one text: only the files `grow` was asked
 * about, never the source index. Where the record's snapshot holds a digest of
 * that text, the text is the one `placeInTexts` proves against it, the
 * checkout's, the commit's or a kept one, and none when no text is; where it
 * holds none, the text at the record's commit. A file that is not a module, or that the text
 * does not hold, has no functions to read and is left out. A file whose text
 * is not read, or that the addon cannot parse, is kept with the reason, so
 * `grow` says its effects were not read.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { extname, isAbsolute } from 'node:path';
import { append } from '@variance-authority/core/append';
import { readTexts } from '../checkout-texts.js';
import { native } from '../addon.js';
import { MODULE_EXTENSIONS } from '../read.js';
import { resolvedImports } from './effects.js';
import { whyAbsent } from './native-modules.js';
import { placeInTexts } from './placed.js';
import { readTextsAt } from './recorded-text.js';
import type { RegionEffects } from './grow-area.js';
import type { FunctionGuards } from './grow-values.js';

/** The addon's reading of one module, `native/src/region_effects.rs`. */
export interface NativeRegionEffects {
  /**
   * Every function of a module, each with whether it writes module state or
   * reads the clock, a random source or `fetch` directly, or `null` when it
   * does not parse. `own` holds the specifiers of its imports that land on
   * the repository's own source: a read handed to one is recorded.
   */
  regionEffects?(source: string, file: string, own: string[]): RegionEffects[] | null;
  /** Every guard a function of a module tests a parameter with (`native/src/region_guards.rs`), or `null` when it does not parse. */
  regionGuards?(source: string, file: string): FunctionGuards[] | null;
  /** The lines the author's comments leave out of the probes (`native/src/left_out.rs`), or `null` when the text does not parse. */
  leftOut?(source: string, file: string): LeftOutLines | null;
  /** Each call, construction and `extends` a module evaluates as it loads (`native/src/load_sites.rs`), or `null` when it does not parse. */
  loadSites?(source: string, file: string): LoadSite[] | null;
  /** Each change a module's functions make to its own top-level bindings (`native/src/module_writes.rs`), or `null` when it does not parse. */
  moduleWrites?(source: string, file: string): ModuleWrite[] | null;
}

/** One change a function makes to a top-level binding of its module. */
export interface ModuleWrite {
  readonly binding: string;
  /** The line the binding is declared on. */
  readonly declared: number;
  readonly line: number;
  /** It gives the binding another value, changes a member of it, or calls a method that changes the collection it was made with. */
  readonly kind: 'assign' | 'member' | 'method';
  readonly method?: string;
  /** The address of the function that makes it, as the record carries it. */
  readonly address: string;
}

/** One use a module's text evaluates as it loads. */
export interface LoadSite {
  /** The address, as a record carries it, of each region around it: the innermost first, its function or the module last. */
  readonly regions: readonly string[];
  readonly name: string;
  readonly line: number;
  readonly kind: 'call' | 'new' | 'extends';
  /** The specifier the name came from; absent for the module's own. */
  readonly from?: string;
  /** An operand, a branch or a default holds it that the expression around it may pass over. */
  readonly conditional: boolean;
}

/** What `variance-disable` and `variance-enable` comments leave out of one module, and the comments that were not followed. */
export interface LeftOutLines {
  /** Each segment's first and last line, its comments included. */
  readonly lines: readonly (readonly [number, number])[];
  /** The first and last line of each function left out that no other function holds: a case that calls one is not recorded. */
  readonly functions: readonly (readonly [number, number])[];
  /** Each comment not followed, at its line, with why. With one, `lines` is empty: the file is probed whole. */
  readonly refused: readonly { readonly line: number; readonly why: string }[];
}

type Effects = readonly RegionEffects[] | { readonly unread: string };

/** The record a file's rows are said in: the commit it was cut at, and the snapshot whose digest names the text it ran over. */
export interface RecordOfRows {
  readonly cut?: string;
  readonly snapshot?: string;
}

/** Why a file's effects are not read when its record ran over a text nothing holds. */
const UNHELD = 'the text its record ran over is neither in the checkout, at the record\'s commit, nor kept';

/**
 * Each module of `asked` under `root` with what its functions do, or why
 * they were not read. A file is read in the text its record's snapshot proves
 * it ran over, else at the commit the record was cut at, else in the checkout.
 */
export function regionEffects(root: string, asked: ReadonlyMap<string, RecordOfRows | undefined>): ReadonlyMap<string, Effects> {
  const read = native()?.regionEffects;
  if (read === undefined) throw new Error(`reading what a region does requires the Sense native addon: ${whyAbsent('regionEffects')}`);
  return readEach(root, asked, (text, file) => read(text, file, ownImports(root, file, text)));
}

/**
 * Each module of `asked` under `root` with the guards its functions test their parameters with, read in the text
 * {@link regionEffects} reads, so a guard's line is in the record's numbers; or why they were not read. A module
 * no text holds is kept with that reason, since its record still names functions whose guards are asked for.
 */
export function regionGuards(root: string, asked: ReadonlyMap<string, RecordOfRows | undefined>): ReadonlyMap<string, readonly FunctionGuards[] | { readonly unread: string }> {
  const read = native()?.regionGuards;
  if (read === undefined) throw new Error(`reading a function's guards requires the Sense native addon: ${whyAbsent('regionGuards')}`);
  const modules = new Map([...asked].filter(([file]) => MODULE_EXTENSIONS.includes(extname(file))));
  return everyFile(modules, readEach(root, modules, read));
}

/** What the comments of `text` leave out, or undefined when no comment of it asks for that. */
export function leftOutOf(text: string, file: string): LeftOutLines | undefined {
  const read = native()?.leftOut;
  if (read === undefined) throw new Error(`reading what a comment leaves out requires the Sense native addon: ${whyAbsent('leftOut')}`);
  const left = read(text, file);
  return left === null || left.lines.length + left.refused.length === 0 ? undefined : left;
}

/** Each module of `asked` with a comment {@link leftOutOf} reads, in the text {@link regionEffects} reads. */
export function leftOutIn(root: string, asked: ReadonlyMap<string, RecordOfRows | undefined>): readonly (LeftOutLines & { readonly file: string })[] {
  return [...readEach(root, asked, (text, file) => leftOutOf(text, file) ?? { lines: [], functions: [], refused: [] })]
    .flatMap(([file, left]) => ('unread' in left || left.lines.length + left.refused.length === 0 ? [] : [{ file, ...left }]));
}

/** What each file of `asked` evaluates as it loads, in the text {@link regionEffects} reads, or why that text was not read. */
export function loadSites(root: string, asked: ReadonlyMap<string, RecordOfRows | undefined>): ReadonlyMap<string, readonly LoadSite[] | { readonly unread: string }> {
  const read = native()?.loadSites;
  if (read === undefined) throw new Error(`reading what a module runs as it loads requires the Sense native addon: ${whyAbsent('loadSites')}`);
  return everyFile(asked, readEach(root, asked, read));
}

/** Each file that was not read, with why, by file. */
export function unreadFiles(unread: ReadonlyMap<string, string>): readonly { readonly file: string; readonly why: string }[] {
  return [...unread].map(([file, why]) => ({ file, why })).sort((left, right) => codeUnitOrder(left.file, right.file));
}

/** `answers`, with why for each file of `asked` it does not hold. */
function everyFile<T>(asked: ReadonlyMap<string, unknown>, answers: ReadonlyMap<string, T | { readonly unread: string }>): ReadonlyMap<string, T | { readonly unread: string }> {
  return new Map([...asked.keys()].map((file) => [
    file,
    answers.get(file) ?? { unread: MODULE_EXTENSIONS.includes(extname(file)) ? UNHELD : 'it is not JavaScript or TypeScript' },
  ]));
}

/** What the functions of each module of `asked` write to its own top-level bindings, in the text {@link regionEffects} reads, or why that text was not read. */
export function moduleWrites(root: string, asked: ReadonlyMap<string, RecordOfRows | undefined>): ReadonlyMap<string, readonly ModuleWrite[] | { readonly unread: string }> {
  const read = native()?.moduleWrites;
  if (read === undefined) throw new Error(`reading what a module's functions write to it requires the Sense native addon: ${whyAbsent('moduleWrites')}`);
  return everyFile(asked, readEach(root, asked, read));
}

/** Each module of `asked` as `read` reads it in the text its record ran over, or why that text was not read. */
function readEach<T>(
  root: string,
  asked: ReadonlyMap<string, RecordOfRows | undefined>,
  read: (text: string, file: string) => T | null,
): ReadonlyMap<string, T | { readonly unread: string }> {
  const modules = [...asked].filter(([file]) => MODULE_EXTENSIONS.includes(extname(file)));
  const texts = framed(root, modules);
  // A file no digest framed is read where its record was cut, or in the checkout.
  const unframed = modules.filter(([file]) => !texts.has(file)).map(([file, record]) => [file, record?.cut] as const);
  const atCut = new Map<string, string[]>();
  for (const [file, cut] of unframed) if (cut !== undefined) append(atCut, cut, file);
  const recorded = readTextsAt(root, atCut);
  for (const [cut, files] of atCut) {
    for (const file of files) {
      const why = recorded.refused.get(cut)?.get(file);
      const text = recorded.texts.get(cut)?.get(file);
      if (why !== undefined) texts.set(file, { unread: why });
      else if (text !== undefined) texts.set(file, text);
    }
  }
  const current = unframed.filter(([, cut]) => cut === undefined).map(([file]) => file);
  for (const [at, text] of readTexts(current, root).entries()) {
    if (text !== undefined) texts.set(current[at]!, 'unread' in text ? { unread: text.unread } : text.text);
  }
  const answers = new Map<string, T | { readonly unread: string }>();
  for (const [file] of modules) {
    const text = texts.get(file);
    if (text === undefined) continue;
    answers.set(file, typeof text === 'string' ? read(text, file) ?? { unread: 'it does not parse' } : text);
  }
  return answers;
}

/**
 * The text each module whose record's snapshot holds a digest of it ran over, as `placeInTexts` frames the
 * checkout's text against that digest, or why none is held. A file the checkout or the snapshot does not hold is
 * left out: no digest checks it.
 */
function framed(root: string, modules: readonly (readonly [string, RecordOfRows | undefined])[]): Map<string, string | { readonly unread: string }> {
  const bySnapshot = new Map<string, string[]>();
  for (const [file, record] of modules) if (record?.snapshot !== undefined) append(bySnapshot, record.snapshot, file);
  const texts = new Map<string, string | { readonly unread: string }>();
  for (const [snapshot, files] of bySnapshot) {
    const held = new Map<string, string>();
    for (const [at, text] of readTexts(files, root).entries()) if (text !== undefined && !('unread' in text)) held.set(files[at]!, text.text);
    for (const [file, placement] of placeInTexts(snapshot, root, held)) texts.set(file, placement.recorded ?? { unread: UNHELD });
  }
  return texts;
}

/**
 * The specifiers `file` imports that land on the repository's own source: not
 * outside the checkout (absolute), nowhere (`''`), or in an installed package.
 */
function ownImports(root: string, file: string, text: string): string[] {
  const sources = native()?.moduleReferences?.(file, text)?.sources ?? [];
  const landed = resolvedImports(root, undefined, file, sources) ?? [];
  return sources.filter((_, at) => {
    const target = landed[at];
    return target !== undefined && target !== '' && !isAbsolute(target) && !target.split('/').includes('node_modules');
  });
}
