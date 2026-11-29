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
 * the answer says so. The whole answer counts against the budget: the opening
 * line and the room to say that names ran out are charged first, then each
 * note, heading and line as it is packed, and the names of what did not fit
 * last, as many as fit, the rest counted. Several asked lines share the one
 * budget, in order, and a range already packed for one of them is named, not
 * packed again, when the slice packed holds the later line.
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

const opening = (budget: number, used: number): string => `Packed within ${budget} tokens, estimated as characters over four: ${used} used.`;

const heading = (item: PackItem, kept: Kept): string =>
  `==> ${item.file}:${span(item.line + kept.from, item.line + kept.from + kept.count - 1)}  ${item.role}${leftOut(item, kept)} <==`;

/** What an item's heading costs at most, cut or whole: its blank line and the longest heading it can have. */
const headingCost = (item: PackItem): number => {
  const whole = item.end - item.line + 1;
  const longest = `==> ${item.file}:${span(item.line, item.end)}  ${item.role}; lines ${span(item.line, item.end)} and ${span(item.line, item.end)} left out, ${tokensOf(item.text ?? [])} tokens <==`;
  return tokensOf(['', longest.length > heading(item, { from: 0, count: whole }).length ? longest : heading(item, { from: 0, count: whole })]);
};

const notPacked = ({ item, why }: Unpacked): string => `  ${item.file}:${span(item.line, item.end)}  ${item.role}: ${why}`;

/** An item's name under `Not packed` at its longest: its own reason, or what it costs against a budget all left. */
const longestName = (item: PackItem, budget: number): string => {
  const why = item.unread ?? 'its lines were not read';
  const cost = `${headingCost(item) + tokensOf(item.text ?? [])} tokens, more than the ${budget} left`;
  return notPacked({ item, why: why.length > cost.length ? why : cost });
};

const ranOut = (count: number): string => `  ${count} more not named here, as the budget ran out`;

/** The asked lines' text within `budget` tokens, the whole answer counted, and the name of everything that did not fit. */
export function packWithin(asks: readonly PackAsk[], budget: number): string {
  const named = asks.reduce((sum, ask) => sum + 1 + ask.around.length + (ask.notes?.length ?? 0), 0);
  // Room to name what does not fit: every item's name at its longest, at most a tenth of the budget, and the line counting the rest.
  const names = asks.flatMap((ask) => [ask.target, ...ask.around]).reduce((sum, item) => sum + tokensOf([longestName(item, budget)]), tokensOf(['', 'Not packed:']));
  const reserve = Math.min(names, Math.floor(budget / 10)) + tokensOf([ranOut(named)]);
  const fixed = tokensOf([opening(budget, budget)]) + reserve;
  if (fixed > budget) throw new Error(`a budget of ${budget} tokens holds nothing: the answer's own lines need ${fixed}`);
  let left = budget - fixed;
  let unsaid = 0;
  const unpacked: Unpacked[] = [];
  const notes: string[] = [];
  const packed: Packed[] = [];
  const costOf = (item: PackItem, kept: Kept): number => tokensOf(['', heading(item, kept)]) + tokensOf(item.text!.slice(kept.from, kept.from + kept.count));
  const take = (item: PackItem, kept: Kept): number => {
    const used = costOf(item, kept);
    packed.push({ item, kept });
    left -= used;
    return used;
  };
  const note = (said: string): void => {
    if (tokensOf([said]) > left) unsaid += 1;
    else [left] = [left - tokensOf([said]), notes.push(said)];
  };
  /** The item packed already: one packed whole that holds it, or its own range packed cut, when the slice holds the line it is asked for. */
  const packedAbove = (item: PackItem): Packed | undefined =>
    packed.find(({ item: was, kept }) => {
      if (was.file !== item.file) return false;
      if (kept.count === was.text!.length) return was.line <= item.line && item.end <= was.end;
      const from = was.line + kept.from;
      return was.line === item.line && was.end === item.end && (item.holds === undefined || (from <= item.holds && item.holds < from + kept.count));
    });
  const above = (ask: PackAsk, item: PackItem, was: Packed): void => {
    const whole = was.kept.count === was.item.text!.length;
    const from = was.item.line + was.kept.from;
    note(`${ask.said}: ${item.file}:${span(item.line, item.end)} is packed above${whole ? '' : `, as lines ${span(from, from + was.kept.count - 1)}`}`);
  };
  const leftWords = (): string => (left <= 0 ? 'with none left' : `more than the ${left} left`);
  for (const ask of asks) {
    let size = 0;
    const { target } = ask;
    for (const said of ask.notes ?? []) note(`${ask.said}: ${said}`);
    const was = target.text === undefined ? undefined : packedAbove(target);
    if (target.text === undefined) {
      unpacked.push({ item: target, why: target.unread ?? 'its lines were not read' });
    } else if (was !== undefined) {
      above(ask, target, was);
      size = headingCost(target) + tokensOf(target.text);
    } else {
      const kept = keep(target, left - headingCost(target));
      if (kept.count === 0) unpacked.push({ item: target, why: `${headingCost(target) + tokensOf(target.text)} tokens, ${leftWords()}` });
      else size = take(target, kept);
    }
    const cap = Math.max(Math.floor(budget / 10), size);
    for (const item of ask.around) {
      if (item.text === undefined) {
        unpacked.push({ item, why: item.unread ?? 'its lines were not read' });
        continue;
      }
      const before = packedAbove(item);
      if (before !== undefined) {
        above(ask, item, before);
        continue;
      }
      const whole = costOf(item, { from: 0, count: item.text.length });
      const within = cut(item.text, cap - headingCost(item));
      if (whole <= Math.min(cap, left)) take(item, { from: 0, count: item.text.length });
      else if (whole > cap && cap <= left && within > 0) take(item, { from: 0, count: within });
      else unpacked.push({ item, why: `${whole} tokens, ${leftWords()}` });
    }
  }
  let room = left + reserve - tokensOf(['', 'Not packed:', ranOut(named)]);
  const rows: string[] = [];
  for (const row of unpacked.map(notPacked)) {
    if (tokensOf([row]) > room) unsaid += 1;
    else [room] = [room - tokensOf([row]), rows.push(row)];
  }
  const body = [
    ...notes,
    ...packed.flatMap(({ item, kept }) => ['', heading(item, kept), ...item.text!.slice(kept.from, kept.from + kept.count)]),
    ...(rows.length === 0 && unsaid === 0 ? [] : ['', 'Not packed:', ...rows, ...(unsaid === 0 ? [] : [ranOut(unsaid)])]),
  ];
  // The opening says what the whole answer costs, itself included: its own count can only shorten as it settles.
  let used = budget;
  for (let settled = false; !settled; ) {
    const whole = tokensOf([opening(budget, used), ...body]);
    [settled, used] = [whole === used, whole];
  }
  return [opening(budget, used), ...body].join('\n');
}

function leftOut(item: PackItem, kept: Kept): string {
  const text = item.text;
  const end = kept.from + kept.count;
  if (text === undefined || kept.count === text.length) return '';
  const spans = [...(kept.from > 0 ? [span(item.line, item.line + kept.from - 1)] : []), ...(end < text.length ? [span(item.line + end, item.end)] : [])];
  return `; lines ${spans.join(' and ')} left out, ${tokensOf([...text.slice(0, kept.from), ...text.slice(end)])} tokens`;
}
