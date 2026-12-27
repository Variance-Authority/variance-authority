// compass: variance-authority.report.agent-surface
/** A project's own file as it stands, and its replacement by one worked out from that. */
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { physical } from '@variance-authority/sense/checkout';
import { checkoutPath } from '@variance-authority/sense/checkout-path';
import { messageOf } from '../config-values.js';

/** One file to replace; `undefined` is a file that is not there. */
export interface Change {
  /** From the root of the checkout, as every path here. */
  readonly path: string;
  readonly before: string | undefined;
  readonly after: string | undefined;
}

/** A file as it stands, or why it cannot be read. */
export type Held = { readonly path: string } & ({
  readonly text: string | undefined;
  /** The file itself, with every link followed. */
  readonly real: string;
  /** Why a write to it would touch something else, or lose bytes. */
  readonly fixed: string | undefined;
} | { readonly unread: string });

export function heldAt(root: string, path: string): Held {
  const at = join(root, path);
  try {
    const bytes = existsSync(at) ? readFileSync(at) : undefined;
    const text = bytes?.toString('utf8');
    const outside = leadsNowhere(root, at) || 'outside' in checkoutPath(physical(root), physical(at));
    const fixed = outside ? 'it leads outside this checkout, or nowhere' : bytes?.equals(Buffer.from(text!)) === false ? 'it is not UTF-8' : undefined;
    return { path, text, real: physical(at), fixed };
  } catch (error) {
    return { path, unread: messageOf(error) };
  }
}

/** Makes each change whose file still reads as `before`, and names those it could not make. */
export function replaceEach(root: string, changes: readonly Change[]): readonly { readonly path: string; readonly why: string }[] {
  return changes.flatMap((change) => {
    const why = replaceAt(root, change);
    return why === undefined ? [] : [{ path: change.path, why }];
  });
}

function replaceAt(root: string, { path, before, after }: Change): string | undefined {
  const now = heldAt(root, path);
  if ('unread' in now) return now.unread;
  if (now.text !== before) return 'it changed after it was shown';
  if (now.fixed !== undefined) return now.fixed;
  try {
    const at = join(root, path);
    // Deleting the link would leave the text it leads to, and that file was never shown.
    if (after === undefined && lstatSync(at).isSymbolicLink()) return 'it is a link to a file that holds nothing else, so delete both by hand';
    if (after === undefined) rmSync(at);
    else {
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, after);
    }
    return undefined;
  } catch (error) {
    return messageOf(error);
  }
}

/** Whether a link on the way from `root` to `at` points at nothing, which leaves no place to compare. */
function leadsNowhere(root: string, at: string): boolean {
  if (at === root) return false;
  return (!existsSync(at) && lstatSync(at, { throwIfNoEntry: false }) !== undefined) || leadsNowhere(root, dirname(at));
}
