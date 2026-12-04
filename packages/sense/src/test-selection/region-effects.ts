// compass: variance-authority.reach
/**
 * What each function of the asked files does that no test can see from
 * outside it, read by the addon (`native/src/region_effects.rs`) from the
 * text the record of its regions was cut from, so what a function does and
 * the row that names it come from one text: only the files `grow` was asked
 * about, never the source index. A file that is not a module, or that the text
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

/**
 * Each module of `asked` under `root` with what its functions do, or why
 * they were not read. A file is read at the commit `asked` gives it, the cut
 * of the record its rows are said in, or in the checkout when it gives none.
 */
export function regionEffects(root: string, asked: ReadonlyMap<string, string | undefined>): ReadonlyMap<string, Effects> {
  const read = native()?.regionEffects;
  if (read === undefined) throw new Error(`reading what a region does requires the Sense native addon: ${whyAbsent('regionEffects')}`);
  const modules = [...asked].filter(([file]) => MODULE_EXTENSIONS.includes(extname(file)));
  const texts = new Map<string, string | { readonly unread: string }>();
  const atCut = new Map<string, string[]>();
  for (const [file, cut] of modules) if (cut !== undefined) atCut.set(cut, [...(atCut.get(cut) ?? []), file]);
  const recorded = readTextsAt(root, atCut);
  for (const [cut, files] of atCut) {
    for (const file of files) {
      const why = recorded.refused.get(cut)?.get(file);
      const text = recorded.texts.get(cut)?.get(file);
      if (why !== undefined) texts.set(file, { unread: why });
      else if (text !== undefined) texts.set(file, text);
    }
  }
  const current = modules.filter(([, cut]) => cut === undefined).map(([file]) => file);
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
