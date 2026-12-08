import { describe, expect, it } from 'vitest';
import { regionKey, sourceCut } from '../test-selection/coverage-rows.js';
import { breakText, type RegionOperator } from './break-text.js';
import { EXTREME } from './extreme-policy.js';

/** Parseable files whose regions span several lines, each written to hold every kind a break is made in. */
const SOURCES: Record<string, string> = {
  declaration: ['export function total(items) {', '  let sum = 0;', '  for (const item of items) sum += item;', '  return sum;', '}', ''].join('\n'),
  arrow: ['export const double = (n) =>', '  n *', '    2;', 'export const after = 1;', ''].join('\n'),
  method: ['export class Box {', '  value(a,', '    b) {', '    return a', '      + b;', '  }', '}', 'export const tail = 2;', ''].join('\n'),
  branch: ['export function pick(flag) {', '  if (flag) {', '    const a = 1;', '    return a;', '  } else {', '    const b = 2;', '    return b;', '  }', '}', ''].join('\n'),
  handler: ['export function guard(run) {', '  try {', '    return run();', '  } catch (error) {', '    const kept = error;', '    return kept;', '  }', '}', ''].join('\n'),
  continuation: ['export async function load(read) {', '  const first = await read();', '  const second = first', '    + 1;', '  return second;', '}', ''].join('\n'),
  params: ['export function handle(err, req, res = {}, next) {', '  return err;', '}', 'export const add = (a, b = 1) => a + b;', ''].join('\n'),
  crlf: 'export function a() {\r\n  return 1;\r\n}\r\nexport const b = 2;\r\n',
};

const lines = (text: string): string[] => text.split('\n');

/** The blocks of a file's cut, as `extremeBreak` breaks them. */
const blocksOf = (source: string, path: string) => sourceCut(source, path, 'presence')?.blocks ?? [];

describe('breakText', () => {
  it('keeps a function\'s parameter list, so its length and defaults stay as they were', () => {
    const source = SOURCES.params!;
    const cut = sourceCut(source, 'params.js', 'presence');
    const [declared, arrow] = (cut?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const brokenOf = (block: NonNullable<typeof declared>): string => {
      const broken = breakText('params.js', source, block, 'returnsNothing');
      if ('reason' in broken) throw new Error(broken.reason);
      return broken.text.slice(block.start);
    };

    expect(brokenOf(declared!)).toMatch(/^\(err, req, res = \{\}, next\) \{/);
    expect(brokenOf(arrow!)).toMatch(/^\(a, b = 1\) => \(/);
  });

  const spans = Object.entries(SOURCES).flatMap(([name, source]) => {
    return blocksOf(source, `${name}.js`).flatMap((block) => (EXTREME.breaks[block.kind] ?? []).map((operator: RegionOperator) => ({ name, source, block, operator })));
  });
  const title = ({ name, block, operator }: (typeof spans)[number]): string => `${name} ${block.kind} at ${block.start}, ${operator}`;

  it('is run over every kind a break is made in, and every break each kind allows', () => {
    const kinds = new Set(spans.map(({ block }) => block.kind));
    for (const kind of ['function', 'branch', 'continuation', 'handler']) expect(kinds).toContain(kind);
    expect(new Set(spans.map(({ operator }) => operator))).toEqual(new Set(['returnsNothing', 'skipped', 'alwaysTaken']));
  });

  const breakable = spans.filter(({ name, source, block, operator }) => !('reason' in breakText(`${name}.js`, source, block, operator)));

  it('breaks some span of every kind every way the kind allows, so the cases below run over each break', () => {
    const made = new Set(breakable.map(({ block, operator }) => `${block.kind} ${operator}`));
    for (const [kind, operators] of Object.entries(EXTREME.breaks)) for (const operator of operators) expect(made).toContain(`${kind} ${operator}`);
  });

  it.each(breakable.map((span) => [title(span), span] as const))(
    'keeps the line count and every line after the span: %s',
    (_title, { name, source, block, operator }) => {
      const broken = breakText(`${name}.js`, source, block, operator);
      if ('reason' in broken) throw new Error(broken.reason);
      const before = lines(source.slice(0, block.start));
      const spanned = lines(source.slice(block.start, block.end)).length - 1;
      const after = lines(source.slice(block.end));
      expect(lines(broken.text)).toHaveLength(lines(source).length);
      // The lines after the span stand on the line they stood on.
      const first = before.length - 1 + spanned;
      expect(lines(broken.text).slice(first + 1)).toEqual(after.slice(1));
      // A branch taken always differs in the condition before it; any other break, only inside the span.
      if (operator !== 'alwaysTaken') expect(lines(broken.text).slice(0, before.length - 1)).toEqual(before.slice(0, -1));
    },
  );

  it.each(breakable.map((span) => [title(span), span] as const))(
    'leaves the cut of the file a row with the broken region\'s key at its lines, and the lines of every other region as they were: %s',
    (_title, { name, source, block, operator }) => {
      const broken = breakText(`${name}.js`, source, block, operator);
      if ('reason' in broken) throw new Error(broken.reason);
      const rows = (text: string) => sourceCut(text, `${name}.js`, 'presence')?.rows ?? [];
      const key = regionKey(rows(source).find((row) => row.startLine === lineOf(source, block.start))!);
      const after = rows(broken.text);

      expect(after.map((row) => regionKey(row))).toContain(key);
      // A region wholly after the span stands on the lines the recording gave it.
      const past = rows(source).filter((row) => row.startLine !== undefined && row.startLine > lineOf(source, block.end));
      for (const row of past) expect(after.some((moved) => regionKey(moved) === regionKey(row) && moved.startLine === row.startLine)).toBe(true);
    },
  );
});

const lineOf = (source: string, offset: number): number => source.slice(0, offset).split('\n').length;
