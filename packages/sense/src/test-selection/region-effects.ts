// compass: variance-authority.reach
/**
 * What each function of the asked files does that no test can see from
 * outside it, read by the addon (`native/src/region_effects.rs`) from the text
 * the checkout holds: only the files `grow` was asked about, never the source
 * index. A file whose text is not read, or that the addon cannot parse, is
 * kept with the reason, so `grow` says its effects were not read.
 */

import { readTexts } from '../checkout-texts.js';
import { native } from '../addon.js';
import { whyAbsent } from './native-modules.js';
import type { RegionEffects } from './grow-area.js';

/** The addon's reading of one module, `native/src/region_effects.rs`. */
export interface NativeRegionEffects {
  /** The functions of a module that write module state or read the clock, a random source or `fetch` directly, or `null` when it does not parse. */
  regionEffects?(source: string, file: string): RegionEffects[] | null;
}

/**
 * Each of `files` under `root` with its functions that write module state or
 * read the clock, a random source or `fetch` directly, or why they were not read.
 */
export function regionEffects(root: string, files: readonly string[]): ReadonlyMap<string, readonly RegionEffects[] | { readonly unread: string }> {
  const read = native()?.regionEffects;
  if (read === undefined) throw new Error(`reading what a region does requires the Sense native addon: ${whyAbsent('regionEffects')}`);
  const texts = readTexts(files, root);
  return new Map(files.map((file, at) => {
    const text = texts[at];
    if (text === undefined) return [file, { unread: 'the checkout does not hold it' }];
    if ('unread' in text) return [file, { unread: text.unread }];
    return [file, read(text.text, file) ?? { unread: 'it does not parse' }];
  }));
}
