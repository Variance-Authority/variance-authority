// compass: variance-authority.report.agent-surface

/**
 * The text an agent is given in place of a large file: where each declaration
 * is, how it is called, what it uses and what stands inside it.
 *
 * Every part is a piece with a rank, and the pieces are taken by rank until the
 * room is spent, so a large file loses detail before it loses a declaration. A
 * piece that did not fit is counted in the last line, never dropped in silence.
 */

import type { Held, Outline } from '@variance-authority/package/outline';

/** The most characters a skeleton takes. */
export const SKELETON_CHARS = 5_000;

/** Kept back for the line that counts what was left out. */
const LEFT_OUT_CHARS = 260;

const HEAD_CHARS = 140;
const LIST_CHARS = 160;

/** The fewest lines a declaration has for its parts to be worth listing before anybody's signature. */
const LARGE_LINES = 60;

/** What a piece is, in the order the room is given out. */
const RANKS = ['declarations', 'parts of large declarations', 'signatures', 'lists of what is used', 'imports of this project', 'doc sentences', 'lists of fields', 'smaller parts', 'imports of packages'] as const;

interface Piece {
  readonly rank: (typeof RANKS)[number];
  /** Among pieces of one rank, the larger is taken first. */
  readonly weight: number;
  readonly text: string;
  /** The piece this one stands under, or continues. */
  readonly under?: Piece;
  /** Whether it ends the line of `under` instead of taking its own. */
  readonly joined?: boolean;
}

/** The skeleton of the file shown as `name`, or nothing when it declares nothing. */
export function skeletonOf({ lines, imports, holds }: Outline, name: string): string | undefined {
  if (holds.length === 0) return undefined;
  const pieces: Piece[] = imports.map(({ from, names, line, exported }) => ({
    rank: /^[.#]/.test(from) ? 'imports of this project' : 'imports of packages',
    weight: names.length,
    text: `${line} ${exported ? 'export from' : 'import'} ${from}${names.length === 0 ? '' : `: ${listed(names)}`}`,
  }));
  const foreign = new Set(imports.flatMap(({ names }) => names));
  for (const one of holds) add(pieces, one, foreign, 0);

  const head = `[${name} has ${lines} lines, and this is its skeleton, not its text: line ranges, declarations and what each uses. Read the range you need. For the whole text, repeat the same call or ask for lines 1–${lines}.]`;
  const taken = fitting(pieces, SKELETON_CHARS - head.length - LEFT_OUT_CHARS);
  const rows: string[] = [head];
  for (const piece of pieces) {
    if (!taken.has(piece)) continue;
    if (piece.joined === true) rows[rows.length - 1] += piece.text;
    else rows.push(piece.text);
  }
  const left = RANKS.flatMap((rank) => {
    const count = pieces.filter((piece) => piece.rank === rank && !taken.has(piece)).length;
    return count === 0 ? [] : [`${count} ${rank}`];
  });
  if (left.length > 0) rows.push(`[Left out for length: ${left.join(', ')}.]`);
  return rows.join('\n');
}

/** A declaration's pieces, in the order they are printed. */
function add(pieces: Piece[], one: Held, foreign: ReadonlySet<string>, depth: number, under?: Piece): void {
  const weight = one.last - one.first + 1;
  const indent = '  '.repeat(depth);
  const [short, rest] = cut(one);
  const top = depth === 0;
  const line: Piece = {
    rank: top ? 'declarations' : depth === 1 && under !== undefined && under.weight >= LARGE_LINES ? 'parts of large declarations' : 'smaller parts',
    weight,
    text: `${indent}${one.first === one.last ? one.first : `${one.first}–${one.last}`} ${short}`,
    ...(under === undefined ? {} : { under }),
  };
  pieces.push(line);
  const detail = (rank: Piece['rank'], text: string, joined = false): void => {
    pieces.push({ rank: top ? rank : 'smaller parts', weight, text: joined ? text : `${indent}  ${text}`, under: line, joined });
  };
  if (rest !== '') detail('signatures', rest, true);
  if (one.says !== undefined) detail('doc sentences', `// ${clipped(one.says, HEAD_CHARS)}`);
  // The file's own names first: they are the way through this file, and an import leads out of it.
  if (one.uses.length > 0 && (top || weight >= LARGE_LINES)) detail('lists of what is used', `uses ${listed([...one.uses.filter((name) => !foreign.has(name)), ...one.uses.filter((name) => foreign.has(name))])}`);
  if (one.members.length > 0 && (top || weight >= LARGE_LINES)) detail('lists of fields', `has ${listed(one.members.map((member) => member.name))}`);
  for (const inner of one.holds) add(pieces, inner, foreign, depth + 1, line);
}

/** A head as far as the name it declares, and the rest of it. */
function cut({ head, name, exported }: Held): readonly [string, string] {
  const whole = `${clipped(head, HEAD_CHARS)}${exported && !head.startsWith('export') ? ' (exported)' : ''}`;
  // The whole word: `port` is also the end of `export`.
  const at = [...whole.matchAll(/[\p{ID_Continue}$#]+/gu)].find(([word]) => word === name)?.index;
  if (name === undefined || at === undefined) return [whole, ''];
  return [whole.slice(0, at + name.length), whole.slice(at + name.length)];
}

function fitting(pieces: readonly Piece[], room: number): ReadonlySet<Piece> {
  const taken = new Set<Piece>();
  let left = room;
  for (const rank of RANKS) {
    // A part is never heavier than what it stands in, and a stable sort keeps the two in order.
    for (const piece of pieces.filter((one) => one.rank === rank).sort((a, b) => b.weight - a.weight)) {
      const cost = piece.text.length + (piece.joined === true ? 0 : 1);
      if (piece.under !== undefined && !taken.has(piece.under)) continue;
      if (cost > left) break;
      taken.add(piece);
      left -= cost;
    }
  }
  return taken;
}

function clipped(text: string, most: number): string {
  return text.length > most ? `${text.slice(0, most)}…` : text;
}

/** As many names as fit a line, and how many more there are. */
function listed(names: readonly string[]): string {
  let text = '';
  for (const [at, name] of names.entries()) {
    const next = at === 0 ? name : `${text}, ${name}`;
    if (at > 0 && next.length > LIST_CHARS) return `${text} and ${names.length - at} more`;
    text = next;
  }
  return text;
}
