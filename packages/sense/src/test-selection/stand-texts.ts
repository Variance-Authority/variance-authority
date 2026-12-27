/**
 * The change since a stand, read from the texts its tests ran over.
 *
 * A run over a working tree with uncommitted edits is evidence of the texts it
 * read, and the commit it stood at names only the others. So a file the stand
 * names a text of (`Stand.texts`) is read from that text to the tree: it is no
 * change when the tree holds it, whichever commit brought it there, and a
 * change when the commit's own text is back. A text nobody kept is unknown,
 * which is never the same: the file is charged whole, and named.
 */

// compass: variance-authority.reach

import { native, nativeRefusal } from '../addon.js';
import { cutFiles, wholeEntry } from './diff-files.js';
import { ranOverNamed } from './place-text.js';
import { readTextsAt } from './recorded-text.js';
import type { Stand } from './stands.js';
import { textChanges, type TextPair } from './text-diff.js';

/** A stand and the change from what its tests ran over to the tree. */
interface StandSince {
  /** The stand, with `changed` read by the texts its tests ran over. */
  readonly stand: Stand;
  /** The diff to the tree with no context lines. */
  readonly diff: string;
  /** The files its tests ran over a text of that is not known, charged whole, in code-unit order. */
  readonly unknown: readonly string[];
  /** The files its tests ran over a text of that the tree does not hold, `unknown` ones included, in code-unit order. */
  readonly moved: readonly string[];
}

/** The checkout and the record the stands are read against. */
interface Against {
  readonly root: string;
  /** The snapshot's commit. */
  readonly commit: string;
  /** The tree's own text of a file a stand names, absent where the tree holds none or it could not be read. */
  readonly tree: (file: string) => string | undefined;
  /** The reader of kept texts (`keptTexts`). */
  readonly kept: (digest: string) => string | undefined;
}

/** A section that says more than its hunks do: the file is gone, or its mode moved, which no text shows. */
const MORE = /^(?:old mode|deleted file mode) /m;

/**
 * Each stand's diff to the tree, `diff`, from its commit, read instead from
 * the texts its tests ran over.
 */
export function sinceTexts(since: readonly { readonly stand: Stand; readonly diff: string }[], against: Against): readonly StandSince[] {
  const named = new Set(since.flatMap(({ stand }) => Object.keys(stand.texts ?? {})));
  if (named.size === 0) return since.map((one) => ({ ...one, unknown: [], moved: [] }));

  const asked = new Map<string, Set<string>>([[against.commit, named]]);
  for (const { stand } of since) {
    const at = asked.get(stand.commit) ?? new Set<string>();
    for (const file of Object.keys(stand.texts ?? {})) at.add(file);
    asked.set(stand.commit, at);
  }
  const { texts } = readTextsAt(against.root, asked);
  const held = new Map([...named].map((file) => [file, digested(against.tree(file))]));

  // Every pair is written by one git process, however many stands name it.
  const pairs = new Map<string, TextPair>();
  const read = since.map(({ stand, diff }) => {
    const ran = Object.entries(stand.texts ?? {});
    if (ran.length === 0) return () => ({ stand, diff, unknown: [], moved: [] });
    const { rest, cut } = cutFiles(diff, new Set(ran.map(([file]) => file)));
    const sections: (string | TextPair)[] = [rest];
    const changed = new Set(stand.changed);
    const unknown: string[] = [];
    const gone: string[] = [];
    for (const [file, digest] of ran) {
      const recorded = texts.get(against.commit)?.get(file);
      const tree = held.get(file);
      const over = ranOverNamed(digest, [tree?.digest], against.kept, [recorded, texts.get(stand.commit)?.get(file)]);
      const text = over === 'held' ? tree?.text : over.text;
      if (text !== undefined && text === recorded) changed.delete(file);
      else changed.add(file);
      if (over !== 'held') gone.push(file);
      const more = MORE.test(cut.get(file) ?? '');
      if (!more && over === 'held') continue;
      if (text === undefined) unknown.push(file);
      if (more || tree === undefined || text === undefined) {
        sections.push(wholeEntry(file));
        continue;
      }
      const key = `${file}\0${digest}`;
      const pair = pairs.get(key) ?? { file, ran: text, tree: tree.text };
      pairs.set(key, pair);
      sections.push(pair);
    }
    const placed = { ...stand, changed: [...changed].sort() };
    return (written: ReadonlyMap<TextPair, string>) =>
      ({ stand: placed, diff: sections.map((one) => typeof one === 'string' ? one : written.get(one)!).join('\n'), unknown: unknown.sort(), moved: gone.sort() });
  });
  const moved = [...pairs.values()];
  const changes = textChanges(moved);
  const written = new Map(moved.map((pair, at) => [pair, changes[at] === undefined ? wholeEntry(pair.file) : `${wholeEntry(pair.file)}\n${changes[at]}`]));
  return read.map((one) => one(written));
}

/** `text` with its digest, unless the bytes it was read from were not all text, and it is not known. */
function digested(text: string | undefined): { readonly text: string; readonly digest: string } | undefined {
  if (text === undefined) return undefined;
  const addon = native();
  if (addon?.decodedDigest === undefined) throw new Error(`a text is named by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  const digest = addon.decodedDigest(text);
  return digest === null ? undefined : { text, digest };
}
