// compass: variance-authority.reach.source-scan

import { native, nativeRefusal } from './addon.js';

/** One file's text, or why it is not read. */
export type CheckoutText = { readonly text: string } | { readonly unread: string };

/**
 * Each of `paths`' text, read by the addon on every core, in the order asked.
 *
 * Without `root`, each path is read off the disk alone: `undefined` where no
 * file is there, and any other failure to read throws, naming the file. With
 * `root`, each is a file under it, read as the checkout holds it: off the
 * disk, or for a file a sparse checkout leaves out of the working tree, its
 * committed blob, read from git's objects. Where git holds no blob for it
 * either, as a `blob:none` clone leaves one, or the disk refuses it, the
 * reason; `undefined` where neither the disk nor git holds the file.
 */
export function readTexts(paths: readonly string[], root?: string): readonly (CheckoutText | undefined)[] {
  const scanner = native();
  if (scanner === undefined) {
    throw new Error(`reading files' texts needs the native scanner: ${nativeRefusal() ?? 'build the scanner again'}`);
  }
  return scanner.readTexts([...paths], root).map((read) => {
    if (read?.text != null) return { text: read.text };
    if (read?.unread != null) return { unread: read.unread };
    return undefined;
  });
}
