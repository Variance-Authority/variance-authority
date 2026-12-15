// compass: variance-authority.reach
/**
 * The text of one file with one region broken in the extreme: a function
 * returns nothing, a branch is skipped or taken always, a continuation or
 * handler is skipped. Or the file with many breaks, those and the fine breaks
 * of `fine-break.ts`, each behind a switch that turns it on, for a run that
 * repeats a case once per break. Or the canary's file, made to throw first
 * thing in each function around a planned region, or the module as it loads
 * where no function holds one.
 */

import { parseSync } from 'oxc-parser';
import type { Block } from '../instrument/index.js';
import { CASE_SCOPE } from '../test-selection/cases.js';
import { instrumenter, nearestOwning } from '../instrument/spliced.js';
import type { FineOperator, FineSite } from './fine-break.js';

/**
 * The file parsed in the dialect the region walk reads it in, as the addon
 * spells it from `dialect` in the instrument crate: JSX on for `.js`, `.mjs` and
 * `.cjs`, each in the source type its extension gives. A region the walk names
 * is then a function this parse finds. An addon built before `parseDialect` is
 * refused: oxc's extension default reads JSX in a `.js` file as an error.
 */
export function parseRead(path: string, text: string): ReturnType<typeof parseSync> {
  const addon = instrumenter();
  if (addon.parseDialect === undefined) throw new Error('proves needs the native scanner to name the walk\'s dialect: build the scanner again');
  return parseSync(path, text, addon.parseDialect(path) ?? {});
}

/** One way a whole region is broken. */
export type RegionOperator = 'returnsNothing' | 'skipped' | 'alwaysTaken';

/** One way a region, or an expression of a function's own code, is broken. */
export type BreakOperator = RegionOperator | FineOperator;

/** The span of the file a region cuts out, as the instrumenter's block holds it. */
export interface BrokenSpan {
  readonly kind: string;
  readonly start: number;
  readonly end: number;
  /** A branch's: the span of its `if`'s condition, and the value of it that takes the branch. */
  readonly guard?: { readonly start: number; readonly end: number; readonly taken: boolean };
}

/**
 * The function whose span runs from `start` to `end`: a function's span runs
 * from its parameters to the end of its body, and its body begins after the
 * span does. A curried arrow's outer body is the inner arrow, which begins
 * where the inner span does, so the outer is the one found.
 */
export function functionAt(program: unknown, start: number, end: number): { readonly start: number; readonly body: { readonly type: string; readonly start: number; readonly end: number } } | undefined {
  return firstNode(program, (found) => {
    const node = found as { start: number; body?: { type: string; start: number; end: number } };
    const { body } = node;
    return body?.end === end && body.start > start && 'params' in node ? { start: node.start, body } : undefined;
  });
}

/**
 * Where the body of that function begins, and whether it is a block, so
 * what lies before the body, its parameters and an arrow, stays as written.
 */
function bodyOf(program: unknown, start: number, end: number): { start: number; block: boolean; statements: readonly Statement[] } | undefined {
  const body = functionAt(program, start, end)?.body as { type: string; start: number; body?: readonly Statement[] } | undefined;
  if (body === undefined) return undefined;
  const block = body.type === 'BlockStatement';
  return { start: body.start, block, statements: block ? body.body ?? [] : [] };
}

type Statement = { readonly directive?: unknown; readonly end: number };

/**
 * What runs `statement` first among `statements`, which open at `opening`:
 * after their directives, or at the opening, written there as `open`.
 */
function firstStatement(statements: readonly Statement[], opening: number, statement: string, open: string): Insertion {
  // A directive, such as `'use strict'`, is one only before every other statement.
  const prologue = statements.findIndex(({ directive }) => typeof directive !== 'string');
  const directives = (prologue === -1 ? statements : statements.slice(0, prologue)).at(-1)?.end;
  const at = directives ?? opening;
  // A directive written without a semicolon ends at the `;` set before the statement.
  return { at, text: directives === undefined ? open : `; ${statement}`, side: 'point', start: at, end: at };
}

/** What `found` answers for the first node of the parsed program it answers for, depth first. */
function firstNode<T>(program: unknown, found: (node: object) => T | undefined): T | undefined {
  const stack: unknown[] = [program];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      stack.push(...node);
      continue;
    }
    const answer = found(node);
    if (answer !== undefined) return answer;
    stack.push(...Object.values(node));
  }
  return undefined;
}

/**
 * What a function's span is replaced with: its parameters as they were, so its
 * length and defaults stand, then a body that is empty. A branch,
 * continuation or handler is skipped with an empty block or a statement. Each
 * carries the span's newlines, inside its brackets where it has them, so every
 * line after the span stands where the recording placed it.
 */
const emptied = (source: string, path: string, { kind, start, end }: BrokenSpan, newlines: string): string | undefined => {
  if (kind !== 'function') return source[start] === '{' ? `{${newlines}}` : `;${newlines}`;
  const body = bodyOf(parseRead(path, source).program, start, end);
  if (body === undefined) return undefined;
  const head = source.slice(start, body.start);
  const rest = newlines.slice(head.split('\n').length - 1);
  return body.block ? `${head}{${rest}}` : `${head}(${rest}undefined)`;
};

/**
 * The file's text with the span broken by `operator`, or why it cannot be. The
 * text parses, has as many lines as the file, and differs from it only inside
 * the span; a branch taken always differs only in the condition that guards it.
 */
export function breakText(path: string, source: string, span: BrokenSpan, operator: RegionOperator): { text: string } | { reason: string } {
  const text = operator === 'alwaysTaken' ? taken(source, span) : spanBroken(path, source, span);
  if ('reason' in text) return text;
  if (text.text === source) return { reason: operator === 'alwaysTaken' ? 'its condition takes it already, so taking it always changes nothing' : 'it is empty already, so breaking it changes nothing' };
  return parseRead(path, text.text).errors.length === 0 ? text : { reason: 'the break does not parse' };
}

function spanBroken(path: string, source: string, span: BrokenSpan): { text: string } | { reason: string } {
  const newlines = '\n'.repeat(source.slice(span.start, span.end).split('\n').length - 1);
  const replaced = emptied(source, path, span, newlines);
  if (replaced === undefined) return { reason: 'no function of the file ends where the region does' };
  return { text: source.slice(0, span.start) + replaced + source.slice(span.end) };
}

/** The file with the condition that guards the branch replaced by the value that takes it, its newlines kept. */
function taken(source: string, { guard }: BrokenSpan): { text: string } | { reason: string } {
  // A guard, not a case: the instrumenter cuts a branch only as a side of an `if`, and carries its condition.
  if (guard === undefined) return { reason: 'the cut names no `if` it is a side of, so it cannot be taken always' };
  const { start, end, taken: value } = guard;
  const newlines = '\n'.repeat(source.slice(start, end).split('\n').length - 1);
  return { text: `${source.slice(0, start)}${value}${newlines}${source.slice(end)}` };
}

/** One break made behind a switch: the span and how it is broken, as `breakText` made it, so an `alwaysTaken` names its `if` and a function's span ends where its body does, or a fine site, and the expression that is true when its switch is on. */
export interface SwitchedBreak {
  readonly span: BrokenSpan | FineSite;
  readonly operator: BreakOperator;
  readonly on: string;
}

/** Text inserted at an offset: a bracket that opens or closes around a span, or a statement at a point, in place of the `cut` characters there. */
export interface Insertion {
  readonly at: number;
  readonly text: string;
  readonly side: 'close' | 'point' | 'open';
  readonly start: number;
  readonly end: number;
  readonly cut?: number;
  /** Where its break nests among the breaks of one span, lower outside: region breaks first, each kind in the file's order. */
  readonly seq?: number;
}

/** Brackets that open at `start` and close at `end`, and between them `cut`, the characters at an offset replaced by a text. */
export function around(start: number, end: number, before: string, after: string, cut?: { at: number; length: number; text: string }): Insertion[] {
  return [
    { at: start, text: before, side: 'open', start, end },
    ...(cut === undefined ? [] : [{ at: cut.at, text: cut.text, side: 'point' as const, start: cut.at, end: cut.at, cut: cut.length }]),
    { at: end, text: after, side: 'close', start, end },
  ];
}

/**
 * The file's text with every break of `switched` behind its switch, and which
 * could be made. With every switch off it is the code as written, line for
 * line; only an operator a fine break switches is replaced. Unlike
 * `breakText`, only a run whose switch says what it reached can read it.
 */
export function switchedText(path: string, source: string, switched: readonly SwitchedBreak[]): { text: string; made: readonly (string | true)[] } {
  const program = parseRead(path, source).program;
  const statements = statementStarts(program, 'ExpressionStatement');
  const made: (string | true)[] = [];
  const kept: (readonly Insertion[])[] = [];
  for (const [seq, each] of switched.entries()) {
    const found = insertionsOf(program, each);
    // A region break outside every fine one of its span: the fine break changes text inside it, which a region break replaces whole.
    const order = 'switched' in each.span ? switched.length + seq : seq;
    const inserted = typeof found === 'string' ? found : found.map((insertion) => ({ ...insertion, seq: order }));
    // Each alone first: one that does not parse leaves the others switched.
    const alone = typeof inserted === 'string' ? inserted : aloneOf(path, source, inserted, statements);
    made.push(typeof alone === 'string' ? alone : true);
    if (typeof alone !== 'string') kept.push(alone);
  }
  // Breaks that parse alone nest as their spans do, so together they parse too; a text that did not would fail the clean attempt, and leave every break to a run of its own.
  return { text: applied(source, kept.flat()), made };
}

/** The starts of the program's statements, of `type` alone when it is given. */
function statementStarts(program: unknown, type?: string): ReadonlySet<number> {
  const starts = new Set<number>();
  firstNode(program, (node) => {
    const each = node as { type?: string; start: number };
    if (type === undefined ? each.type?.endsWith('Statement') === true : each.type === type) starts.add(each.start);
    return undefined;
  });
  return starts;
}

/**
 * One break's insertions, when its switched text parses and a statement still
 * starts where each expression statement its switch opens in front of did: a
 * `(` there can join the line before, which the parse says and no token does.
 */
function aloneOf(path: string, source: string, inserted: readonly Insertion[], statements: ReadonlySet<number>): readonly Insertion[] | string {
  const parsed = parseRead(path, applied(source, inserted));
  if (parsed.errors.length > 0) return 'the break does not parse behind its switch';
  const opened = inserted.filter(({ side, at }) => side === 'open' && statements.has(at)).map(({ at }) => at);
  if (opened.length === 0) return inserted;
  const after = statementStarts(parsed.program);
  return opened.every((at) => after.has(at)) ? inserted : 'it starts a statement after a line it could join, so its switch cannot go in front of it';
}

/**
 * The file's text with the function nearest around each of `spans`, read up
 * the `owner` of each block of the file's cut `blocks`, made to throw `thrown`
 * first thing in its body, or the module first thing as it loads where no
 * function holds a span. A file whose spans all sit in functions loads as
 * written: where a seam holds the throw while the file loads, a function
 * entered then hands it over and returns as written, and the seam raises it at
 * the end of each case that met no throw of its own, so a test that enters a
 * span, as it runs or through work its file does as it loads, fails inside its
 * own run; no newline is inserted, so every line stands where the recording
 * placed it.
 */
export function enteredThrows(path: string, source: string, blocks: ReadonlyMap<number, Block>, spans: readonly Block[], thrown: string): string {
  const program = parseRead(path, source).program;
  const throws = `throw new Error(${JSON.stringify(thrown)});`;
  // A function the module also calls as it loads, or a describe body does, hands its throw to the seam, which holds it
  // for the cases; it throws as entered where no seam installed the case scope. It asks through a function the source
  // does not spell, so no binding of the broken function hides the global.
  let held = '__varianceAuthorityHeld';
  for (let more = 1; source.includes(held); more += 1) held = `__varianceAuthorityHeld${more}`;
  const scope = `globalThis[Symbol.for(${JSON.stringify(Symbol.keyFor(CASE_SCOPE))})]`;
  // The Function constructor, reached from a literal, compiles its body once in the global scope, past the module's own
  // `globalThis` or `Symbol`; a page that refuses to compile it answers as no seam does.
  const declared = `function ${held}() { try { return (${held}.ask ??= (() => {}).constructor("thrown", ${JSON.stringify(`return ${scope}?.hold?.(thrown);`)}))(new Error(${JSON.stringify(thrown)})); } catch { return undefined; } }`;
  const entered = `if (!${held}()) ${throws}`;
  const nearest = new Map(spans.map((span) => {
    const fn = nearestOwning(span, ({ kind }) => kind === 'function', ({ owner }) => (owner === undefined ? undefined : blocks.get(owner)));
    return [fn.ordinal, fn] as const;
  }));
  // An expression body throws before it is read, as a block throws before its first statement.
  const inserted = [...nearest.values()].flatMap((fn) => {
    if (fn.kind === 'function') return atEntry(program, fn.start, fn.end, entered, `(() => { ${entered} })(), `);
    // No function holds a region a case entered by loading its module in its own run: the module throws as it loads, after its directives.
    const { body, hashbang } = program as { body: readonly Statement[]; hashbang?: { end: number } | null };
    // A hashbang is a comment to the end of its line, so the module opens on the next one.
    const opening = hashbang ? source.indexOf('\n', hashbang.end) + 1 : 0;
    return [firstStatement(body, opening, throws, `${throws} `)];
  });
  const made = applied(source, inserted);
  if (![...nearest.values()].some(({ kind }) => kind === 'function')) return made;
  // On the last line, which a file ending in a newline leaves empty, so no line moves; after it otherwise.
  return source.endsWith('\n') ? `${made}${declared}` : `${made}\n${declared}`;
}

/**
 * What makes the function at `start`-`end` run `statement` first thing in its
 * body: after its directives in a block body, and in an expression body as
 * `expression` written before the value is read.
 */
function atEntry(program: unknown, start: number, end: number, statement: string, expression: string): Insertion[] {
  // A function of the cut has a body by construction.
  const body = bodyOf(program, start, end)!;
  if (!body.block) return around(body.start, end, `(${expression}(`, '))');
  return [firstStatement(body.statements, body.start + 1, statement, ` ${statement}`)];
}

/** Where one break's switch goes, or why it cannot go in. */
function insertionsOf(program: unknown, { span, operator, on }: SwitchedBreak): readonly Insertion[] | string {
  if ('switched' in span) return span.switched(on);
  const { start, end } = span;
  if (operator === 'alwaysTaken') {
    const guard = span.guard!;
    return around(guard.start, guard.end, `((${on}) ? ${guard.taken} : (`, '))');
  }
  if (span.kind === 'function') return atEntry(program, start, end, `if (${on}) return;`, `(${on}) ? undefined : `);
  if (declaresPast(program, start, end)) return 'it declares a name the code around it may read, so it cannot be skipped behind a switch';
  // Two braces, so an `else` after the span stays the `if`'s it was.
  return around(start, end, `{if (!(${on})) {`, '}}');
}

/** The source with each insertion made, those at one offset closing inner first, then points, then opening outer first; of one span, the earlier break outside. */
function applied(source: string, insertions: readonly Insertion[]): string {
  const rank = { close: 0, point: 1, open: 2 } as const;
  const sorted = [...insertions].sort((a, b) =>
    a.at - b.at
    || rank[a.side] - rank[b.side]
    || (a.side === 'close' ? b.start - a.start : b.end - b.start - (a.end - a.start))
    || (a.side === 'close' ? (b.seq ?? 0) - (a.seq ?? 0) : (a.seq ?? 0) - (b.seq ?? 0)));
  let text = '';
  let from = 0;
  for (const { at, text: inserted, cut } of sorted) {
    text += source.slice(from, at) + inserted;
    from = Math.max(from, at + (cut ?? 0));
  }
  return text + source.slice(from);
}

/**
 * Whether the span declares a name the code around it may read: a block
 * around the span hides a name it declares block-scoped, or a function, from
 * a closure before it and the code after it, and leaves a `var` it declares
 * declared, where the break removes it. Any name the span declares outside a
 * function within it counts, when the function or file holding the span names
 * it outside the span; a name that only shares its spelling with another is
 * declined too, as a break left to a run of its own.
 */
function declaresPast(program: unknown, start: number, end: number): boolean {
  type Node = { type?: string; start: number; end: number; name?: unknown; id?: Node | null };
  const functions: Node[] = [];
  const declarations: Node[] = [];
  const identifiers: Node[] = [];
  firstNode(program, (node) => {
    const each = node as Node;
    if ('params' in node) functions.push(each);
    if ((each.type === 'VariableDeclarator' || each.type === 'FunctionDeclaration' || each.type === 'ClassDeclaration') && each.id) declarations.push(each);
    if (each.type === 'Identifier' && typeof each.name === 'string') identifiers.push(each);
    return undefined;
  });
  const within = (node: Node, outer: { start: number; end: number }): boolean => node.start >= outer.start && node.end <= outer.end;
  const span = { start, end };
  // A declaration inside a function within the span is that function's; the function's own name is the span's.
  const own = declarations.filter((each) => within(each, span) && !functions.some((fn) => within(fn, span) && each.start > fn.start && each.end <= fn.end));
  const names = new Set(identifiers.filter((name) => own.some(({ id }) => within(name, id!))).map(({ name }) => name));
  if (names.size === 0) return false;
  const scope = functions.filter((fn) => fn.start <= start && fn.end >= end).sort((a, b) => b.start - a.start)[0] ?? { start: 0, end: Number.POSITIVE_INFINITY };
  return identifiers.some((each) => names.has(each.name) && within(each, scope) && (each.end <= start || each.start >= end));
}
