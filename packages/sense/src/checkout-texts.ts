// compass: variance-authority.reach.source-scan

import { native, nativeRefusal } from './addon.js';

/** One file as the checkout holds it: its text, or why it is not read. */
export type CheckoutText = { readonly text: string } | { readonly unread: string };

/**
 * Each of `files`' text, relative to `root`, as the checkout holds it, in the
 * order asked: off the disk, or for a file a sparse checkout leaves out of
 * the working tree, its committed blob, read by the addon from git's objects.
 * Where git holds no blob for it either, as a `blob:none` clone leaves one,
 * the reason; `undefined` where neither the disk nor git holds the file.
 */
export function checkoutTexts(root: string, files: readonly string[]): readonly (CheckoutText | undefined)[] {
  const scanner = native();
  if (scanner?.checkoutTexts === undefined) {
    throw new Error(`reading the checkout's texts needs the native scanner: ${nativeRefusal() ?? 'build the scanner again'}`);
  }
  return scanner.checkoutTexts(root, [...files]).map((read) => {
    if (read == null) return undefined;
    return read.text == null ? { unread: read.unread ?? 'git holds no blob for it' } : { text: read.text };
  });
}
