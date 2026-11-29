/**
 * `docs_orient`'s answer under a budget: the text around each asked line,
 * packed in the order it matters to an edit there, within a number of tokens.
 *
 * The declaration holding the line comes first, cut at a line when it alone is
 * larger than the budget, around the asked line when its first lines would
 * leave that line out. Then each recorded neighbour in the order handed
 * over: a neighbour costs at most a tenth of the budget, or the declaration's
 * own size when that is larger, and one larger than that is cut to it; one
 * that does not fit what is left is named with what it would cost, not
 * dropped. A token is estimated as four characters, the newline counted, and
 * the answer says so. Several asked lines share the one budget, in order, and
 * a range already packed whole for one of them is named, not packed again.
 *
 * Nothing here reads a file: the shell hands over each item's lines, or why it
 * has none.
 */

// compass: variance-authority.report.agent-surface

/** One line range to pack. */
export interface PackItem {
  readonly file: string;
  readonly line: number;
  readonly end: number;
  /** What it is to the asked line, said after its place: `function total, holding line 12`. */
  readonly role: string;
  /** The asked line it holds, kept in the answer when the item is cut: a declaration's. */
  readonly holds?: number;
  /** Its lines, `line` to `end`; absent when they were not read, and `unread` says why. */
  readonly text?: readonly string[];
  readonly unread?: string;
}

/** One asked line: the declaration holding it, then its neighbours in the order to pack them. */
export interface PackAsk {
  /** The ask as it was said: `src/cart.ts:12`. */
  readonly said: string;
  readonly target: PackItem;
  readonly around: readonly PackItem[];
  /** What the answer says about the ask besides its text: why no neighbour was read, or a case with no body to pack. */
  readonly notes?: readonly string[];
}

const CHARACTERS_PER_TOKEN = 4;

const tokensOf = (text: readonly string[]): number => Math.ceil(text.reduce((sum, line) => sum + line.length + 1, 0) / CHARACTERS_PER_TOKEN);

const span = (line: number, end: number): string => (line === end ? `${line}` : `${line}-${end}`);

/** The most lines from the first that cost at most `limit` tokens. */
function cut(text: readonly string[], limit: number): number {
  let kept = 0;
  while (kept < text.length && tokensOf(text.slice(0, kept + 1)) <= limit) kept += 1;
  return kept;
}

/** The lines kept of an item, from its `from`th line: `count` of them. */
interface Kept {
  readonly from: number;
  readonly count: number;
}

/** The most lines that cost at most `limit` tokens, from the first, or around the line the item holds when the first would leave it out. */
function keep(item: PackItem, limit: number): Kept {
  const text = item.text!;
  const count = cut(text, limit);
  const at = item.holds === undefined ? -1 : item.holds - item.line;
  if (at < count || at >= text.length || tokensOf([text[at]!]) > limit) return { from: 0, count };
  let from = at;
  let end = at + 1;
  for (let grew = true; grew; ) {
    grew = false;
    if (from > 0 && tokensOf(text.slice(from - 1, end)) <= limit) [from, grew] = [from - 1, true];
    if (end < text.length && tokensOf(text.slice(from, end + 1)) <= limit) [end, grew] = [end + 1, true];
  }
  return { from, count: end - from };
}

interface Packed {
  readonly item: PackItem;
  readonly kept: Kept;
}

interface Unpacked {
  readonly item: PackItem;
  readonly why: string;
}

/** The asked lines' text within `budget` tokens, and the name of everything that did not fit. */
export function packWithin(asks: readonly PackAsk[], budget: number): string {
  let left = budget;
  const unpacked: Unpacked[] = [];
  const notes: string[] = [];
  const packed: Packed[] = [];
  const take = (item: PackItem, kept: Kept): number => {
    const used = tokensOf(item.text!.slice(kept.from, kept.from + kept.count));
    packed.push({ item, kept });
    left -= used;
    return used;
  };
  const packedAbove = (item: PackItem): Packed | undefined =>
    packed.find((was) => was.item.file === item.file && (was.kept.count === was.item.text!.length ? was.item.line <= item.line && item.end <= was.item.end : was.item.line === item.line && was.item.end === item.end));
  const above = (ask: PackAsk, item: PackItem, was: Packed): void => {
    const whole = was.kept.count === was.item.text!.length;
    const from = was.item.line + was.kept.from;
    notes.push(`${ask.said}: ${item.file}:${span(item.line, item.end)} is packed above${whole ? '' : `, as lines ${span(from, from + was.kept.count - 1)}`}`);
  };
  const leftWords = (): string => (left === 0 ? 'with none left' : `more than the ${left} left`);
  for (const ask of asks) {
    let size = 0;
    const { target } = ask;
    if (target.text === undefined) {
      unpacked.push({ item: target, why: target.unread ?? 'its lines were not read' });
    } else if (packedAbove(target) !== undefined) {
      above(ask, target, packedAbove(target)!);
      size = tokensOf(target.text);
    } else {
      const kept = keep(target, left);
      if (kept.count === 0) unpacked.push({ item: target, why: `${tokensOf(target.text)} tokens, ${leftWords()}` });
      else size = take(target, kept);
    }
    notes.push(...(ask.notes ?? []).map((note) => `${ask.said}: ${note}`));
    const cap = Math.max(Math.floor(budget / 10), size);
    for (const item of ask.around) {
      if (item.text === undefined) {
        unpacked.push({ item, why: item.unread ?? 'its lines were not read' });
        continue;
      }
      const was = packedAbove(item);
      if (was !== undefined) {
        above(ask, item, was);
        continue;
      }
      const whole = tokensOf(item.text);
      if (whole <= Math.min(cap, left)) take(item, { from: 0, count: item.text.length });
      else if (whole > cap && cap <= left && cut(item.text, cap) > 0) take(item, { from: 0, count: cut(item.text, cap) });
      else unpacked.push({ item, why: `${whole} tokens, ${leftWords()}` });
    }
  }
  return [
    `Packed within ${budget} tokens, estimated as characters over four: ${budget - left} used.`,
    ...notes,
    ...packed.flatMap(({ item, kept }) => [
      '',
      `==> ${item.file}:${span(item.line + kept.from, item.line + kept.from + kept.count - 1)}  ${item.role}${leftOut(item, kept)} <==`,
      ...item.text!.slice(kept.from, kept.from + kept.count),
    ]),
    ...(unpacked.length === 0 ? [] : ['', 'Not packed:', ...unpacked.map(({ item, why }) => `  ${item.file}:${span(item.line, item.end)}  ${item.role}: ${why}`)]),
  ].join('\n');
}

function leftOut(item: PackItem, kept: Kept): string {
  const text = item.text!;
  const end = kept.from + kept.count;
  if (kept.count === text.length) return '';
  const spans = [...(kept.from > 0 ? [span(item.line, item.line + kept.from - 1)] : []), ...(end < text.length ? [span(item.line + end, item.end)] : [])];
  return `; lines ${spans.join(' and ')} left out, ${tokensOf([...text.slice(0, kept.from), ...text.slice(end)])} tokens`;
}
