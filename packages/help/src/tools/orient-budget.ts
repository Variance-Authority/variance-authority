/**
 * `docs_orient`'s answer under a budget: the text around each asked line,
 * packed in the order it matters to an edit there, within a number of tokens.
 *
 * The declaration holding the line comes first, cut at a line when it alone is
 * larger than the budget. Then each recorded neighbour in the order handed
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

interface Packed {
  readonly item: PackItem;
  readonly kept: number;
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
  const take = (item: PackItem, kept: number): number => {
    const used = tokensOf(item.text!.slice(0, kept));
    packed.push({ item, kept });
    left -= used;
    return used;
  };
  const packedAbove = (item: PackItem): boolean =>
    packed.some((was) => was.kept === was.item.text!.length && was.item.file === item.file && was.item.line <= item.line && item.end <= was.item.end);
  const above = (ask: PackAsk, item: PackItem): void => {
    notes.push(`${ask.said}: ${item.file}:${span(item.line, item.end)} is packed above`);
  };
  const leftWords = (): string => (left === 0 ? 'with none left' : `more than the ${left} left`);
  for (const ask of asks) {
    let size = 0;
    const { target } = ask;
    if (target.text === undefined) {
      unpacked.push({ item: target, why: target.unread ?? 'its lines were not read' });
    } else if (packedAbove(target)) {
      above(ask, target);
      size = tokensOf(target.text);
    } else {
      const kept = cut(target.text, left);
      if (kept === 0) unpacked.push({ item: target, why: `${tokensOf(target.text)} tokens, ${leftWords()}` });
      else size = take(target, kept);
    }
    notes.push(...(ask.notes ?? []).map((note) => `${ask.said}: ${note}`));
    const cap = Math.max(Math.floor(budget / 10), size);
    for (const item of ask.around) {
      if (item.text === undefined) {
        unpacked.push({ item, why: item.unread ?? 'its lines were not read' });
        continue;
      }
      if (packedAbove(item)) {
        above(ask, item);
        continue;
      }
      const whole = tokensOf(item.text);
      if (whole <= Math.min(cap, left)) take(item, item.text.length);
      else if (whole > cap && cap <= left && cut(item.text, cap) > 0) take(item, cut(item.text, cap));
      else unpacked.push({ item, why: `${whole} tokens, ${leftWords()}` });
    }
  }
  return [
    `Packed within ${budget} tokens, estimated as characters over four: ${budget - left} used.`,
    ...notes,
    ...packed.flatMap(({ item, kept }) => ['', `==> ${item.file}:${span(item.line, item.line + kept - 1)}  ${item.role}${leftOut(item, kept)} <==`, ...item.text!.slice(0, kept)]),
    ...(unpacked.length === 0 ? [] : ['', 'Not packed:', ...unpacked.map(({ item, why }) => `  ${item.file}:${span(item.line, item.end)}  ${item.role}: ${why}`)]),
  ].join('\n');
}

function leftOut(item: PackItem, kept: number): string {
  const text = item.text!;
  if (kept === text.length) return '';
  return `; lines ${span(item.line + kept, item.end)} left out, ${tokensOf(text.slice(kept))} tokens`;
}
