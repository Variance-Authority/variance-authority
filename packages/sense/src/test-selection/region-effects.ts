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

import { extname, isAbsolute } from 'node:path';
import { readTexts } from '../checkout-texts.js';
import { native } from '../addon.js';
import { MODULE_EXTENSIONS } from '../read.js';
import { resolvedImports } from './effects.js';
import { whyAbsent } from './native-modules.js';
import { placeInTexts } from './placed.js';
import { readTextsAt } from './recorded-text.js';
import type { RegionEffects } from './grow-area.js';

/** The addon's reading of one module, `native/src/region_effects.rs`. */
export interface NativeRegionEffects {
  /**
   * Every function of a module, each with whether it writes module state or
   * reads the clock, a random source or `fetch` directly, or `null` when it
   * does not parse. `own` holds the specifiers of its imports that land on
   * the repository's own source: a read handed to one is recorded.
   */
  regionEffects?(source: string, file: string, own: string[]): RegionEffects[] | null;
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
  const modules = [...asked].filter(([file]) => MODULE_EXTENSIONS.includes(extname(file)));
  const texts = framed(root, modules);
  // A file no digest framed is read where its record was cut, or in the checkout.
  const unframed = modules.filter(([file]) => !texts.has(file)).map(([file, record]) => [file, record?.cut] as const);
  const atCut = new Map<string, string[]>();
  for (const [file, cut] of unframed) if (cut !== undefined) atCut.set(cut, [...(atCut.get(cut) ?? []), file]);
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
  const effects = new Map<string, Effects>();
  for (const [file] of modules) {
    const text = texts.get(file);
    if (text === undefined) continue;
    effects.set(file, typeof text === 'string' ? read(text, file, ownImports(root, file, text)) ?? { unread: 'it does not parse' } : text);
  }
  return effects;
}

/**
 * The text each module whose record's snapshot holds a digest of it ran over, as `placeInTexts` frames the
 * checkout's text against that digest, or why none is held. A file the checkout or the snapshot does not hold is
 * left out: no digest checks it.
 */
function framed(root: string, modules: readonly (readonly [string, RecordOfRows | undefined])[]): Map<string, string | { readonly unread: string }> {
  const bySnapshot = new Map<string, string[]>();
  for (const [file, record] of modules) if (record?.snapshot !== undefined) bySnapshot.set(record.snapshot, [...(bySnapshot.get(record.snapshot) ?? []), file]);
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
