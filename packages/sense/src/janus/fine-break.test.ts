import { describe, expect, it } from 'vitest';
import { sourceCut } from '../test-selection/coverage-rows.js';
import { breakText, switchedText } from './break-text.js';
import { fineSites } from './fine-break.js';

/** Two functions whose own code holds a site of every fine break, and one nested function whose code is its own. */
const SOURCE = [
  'export function admit(cut, cheap, spent) {',
  '  if (cut > 0) log.push(cut);',
  '  return cut === 0 && (cheap || spent < 2) && !log.length;',
  '}',
  'export function summary(items) {',
  '  const total = items.reduce((sum, n) => sum + n * 2, 0);',
  '  return { total, ...extra, count: items.length };',
  '}',
  '',
].join('\n');

const blocks = (sourceCut(SOURCE, 'fine.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
const admitBlock = blocks.find(({ start }) => SOURCE.slice(start).startsWith('(cut'))!;
const summaryBlock = blocks.find(({ start }) => SOURCE.slice(start).startsWith('(items'))!;

/** What the functions return on inputs that reach every site, with each switch as `on` says. */
function outcomes(text: string, on: (id: number) => boolean): unknown {
  const made = new Function('on', 'log', 'extra', `${text.replaceAll('export ', '')}\nreturn { admit, summary };`) as (
    on: (id: number) => boolean,
    log: number[],
    extra: object,
  ) => { admit: (cut: number, cheap: boolean, spent: number) => boolean; summary: (items: number[]) => object };
  const log: number[] = [];
  const { admit, summary } = made(on, log, { more: 1 });
  return { admitted: [admit(0, true, 5), admit(0, false, 5), admit(1, false, 5)], log, summary: summary([1, 2]) };
}

describe('fineSites', () => {
  it('names each condition, operator, literal, call statement and property of a function\'s own code, by where its change stands, and nothing of a function nested in it', () => {
    const said = (block: typeof admitBlock) => fineSites('fine.js', SOURCE, block, blocks).map(({ line, column, change }) => `${line}:${column} ${change}`);

    expect(said(admitBlock)).toEqual([
      '2:7 condition negated',
      '2:11 `>` → `>=`',
      '2:13 `0` → `1`',
      '2:16 call removed',
      '3:14 `===` → `!==`',
      '3:18 `0` → `1`',
      '3:20 `&&` → `||`',
      '3:30 `||` → `&&`',
      '3:39 `<` → `<=`',
      '3:41 `2` → `3`',
      '3:44 `&&` → `||`',
      '3:47 `!` dropped',
    ]);
    // The reducer's `* 2` is the arrow's own code, a region of its own.
    expect(said(summaryBlock)).toEqual([
      '6:55 `0` → `1`',
      '7:12 property `total` removed',
      '7:19 spread `...extra` removed',
      '7:29 property `count` removed',
    ]);
  });

  it('makes every site behind its switch, so with every switch off the code is the code as written, and each switch on alone changes only its own site', () => {
    const sites = [...fineSites('fine.js', SOURCE, admitBlock, blocks), ...fineSites('fine.js', SOURCE, summaryBlock, blocks)];
    const switched = switchedText('fine.js', SOURCE, sites.map((site, id) => ({ span: site, operator: site.operator, on: `on(${id})` })));
    const clean = outcomes(SOURCE, () => false);

    expect(switched.made).toEqual(sites.map(() => true));
    expect(switched.text.split('\n')).toHaveLength(SOURCE.split('\n').length);
    expect(outcomes(switched.text, () => false)).toEqual(clean);
    const changed = sites.map((_, id) => outcomes(switched.text, (each) => each === id));
    const at = (change: string, line: number) => changed[sites.findIndex((site) => site.change === change && site.line === line)];

    // `cut === 0 || (…)` admits a call with nothing cheap and nothing cut.
    expect(at('`&&` → `||`', 3)).toEqual({ ...(clean as object), admitted: [true, true, false] });
    expect(clean).toEqual({ admitted: [true, false, false], log: [1], summary: { total: 6, more: 1, count: 2 } });
    expect(at('call removed', 2)).toEqual({ admitted: [true, false, false], log: [], summary: { total: 6, more: 1, count: 2 } });
    expect(at('property `total` removed', 7)).toEqual({ admitted: [true, false, false], log: [1], summary: { more: 1, count: 2 } });
    expect(at('spread `...extra` removed', 7)).toEqual({ admitted: [true, false, false], log: [1], summary: { total: 6, count: 2 } });
    expect(at('`0` → `1`', 6)).toEqual({ admitted: [true, false, false], log: [1], summary: { total: 7, more: 1, count: 2 } });
    expect(at('condition negated', 2)).toEqual({ admitted: [false, false, false], log: [0, 0], summary: { total: 6, more: 1, count: 2 } });
    expect(changed.filter((each) => JSON.stringify(each) !== JSON.stringify(clean)).length).toBeGreaterThan(8);
  });

  it('names a replacement that replays each logical switch with the parser’s grouping', () => {
    const source = 'export function decide(a, b, c) { return a /* && */ && b && c; }';
    const functions = (sourceCut(source, 'decide.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const sites = fineSites('decide.js', source, functions[0]!, functions);
    const switched = switchedText('decide.js', source, sites.map((site, id) => ({ span: site, operator: site.operator, on: `on(${id})` })));
    const inputs = [
      [true, false, false], [true, false, true], [false, true, true], [false, false, false],
    ] as const;
    const run = (text: string, on: (id: number) => boolean) => {
      const decide = new Function('on', `${text.replace('export ', '')}\nreturn decide;`)(on) as (a: boolean, b: boolean, c: boolean) => boolean;
      return inputs.map(([a, b, c]) => decide(a, b, c));
    };

    expect(switched.made).toEqual([true, true]);
    const replacements = [
      { before: 'a /* && */ && b', after: '(a /* && */ || b)' },
      { before: 'a /* && */ && b && c', after: '((a /* && */ && b) || c)' },
    ];
    expect(sites).toMatchObject(replacements.map((replacement) => ({ replacement })));
    for (const [id, { before, after }] of replacements.entries()) {
      expect(run(source.replace(before, after), () => false)).toEqual(run(switched.text, (each) => each === id));
    }
    expect(run(source.replace('&& b', '|| b'), () => false)).not.toEqual(run(switched.text, (id) => id === 0));
  });

  it.each([
    [
      'an ordinary function call',
      'function inspect() { return inspect.caller === decide; } function decide(pass) { return pass || inspect(); }',
      [true, true],
    ],
    [
      'direct eval',
      'function decide(pass) { pass && (eval)("var seen = true"); return typeof seen; }',
      ['boolean', 'undefined'],
    ],
    [
      'class evaluation',
      'function decide(pass) { const result = pass && class { static { this.answer = eval("40 + 2"); } }; return result.answer ?? result; }',
      [42, false],
    ],
  ] as const)('replays a logical swap without changing the operand scope for %s', (_case, source, clean) => {
    const functions = (sourceCut(source, 'decide.cjs', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const decide = functions.find(({ start }) => source.slice(start).startsWith('(pass'))!;
    const site = fineSites('decide.cjs', source, decide, functions).find(({ operator }) => operator === 'swapped')!;
    const switched = switchedText('decide.cjs', source, [{ span: site, operator: site.operator, on: 'on(0)' }]);
    const run = (text: string, enabled: boolean) => {
      const decide = new Function('on', `${text}\nreturn decide;`)(() => enabled) as (pass: boolean) => unknown;
      return [decide(true), decide(false)];
    };

    expect(switched.made).toEqual([true]);
    expect(run(switched.text, false)).toEqual(clean);
    const { before, after } = site.replacement!;
    expect(run(switched.text, true)).toEqual(run(source.replace(before, after), false));
  });

  it.each([
    ['called', '(left && right)()'],
    ['optionally called', '(left && right)?.()'],
    ['used as a tag', '(left && right)`text`'],
  ] as const)('returns a value with no receiver when the result is %s', (_case, expression) => {
    const source = `function decide(left, right) { return ${expression}; }`;
    const functions = (sourceCut(source, 'decide.cjs', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const site = fineSites('decide.cjs', source, functions[0]!, functions)[0]!;
    const switched = switchedText('decide.cjs', source, [{ span: site, operator: site.operator, on: 'on(0)' }]);
    const withoutReceiver = new Function('"use strict"; return this === undefined;');
    const run = (text: string, enabled: boolean, left: boolean) =>
      new Function('on', 'left', 'right', `${text}\nreturn decide(left, right);`)(() => enabled, left, withoutReceiver);

    expect(switched.made).toEqual([true]);
    expect(run(source, false, true)).toBe(true);
    expect(run(switched.text, false, true)).toBe(true);
    const { before, after } = site.replacement!;
    expect(run(source.replace(before, after), false, false)).toBe(true);
    expect(run(switched.text, true, false)).toBe(true);
  });

  it('bumps a computed key\'s number and no written key\'s, swaps the operator and not its spelling in a comment beside it, and gives the operand itself when its `!` is dropped', () => {
    const source = 'export function pick(a, b, items) {\n  return [{ [0]: a /* < */ < b, 1: 2 }, !items];\n}\n';
    const functions = (sourceCut(source, 'pick.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const sites = fineSites('pick.js', source, functions[0]!, functions);
    const switched = switchedText('pick.js', source, sites.map((site, id) => ({ span: site, operator: site.operator, on: `on(${id})` })));
    const pick = (on: (id: number) => boolean) =>
      (new Function('on', `${switched.text.replaceAll('export ', '')}\nreturn pick;`) as (on: (id: number) => boolean) => (a: number, b: number, items: number[]) => unknown)(on);
    const at = (change: string) => sites.findIndex((site) => site.change === change);

    expect(sites.map(({ line, column, change }) => `${line}:${column} ${change}`)).toEqual([
      '2:11 entry `{ [0]: a /* < */ < b, 1: 2 }` removed',
      '2:13 property `0` removed',
      '2:14 `0` → `1`',
      '2:28 `<` → `<=`',
      '2:33 property `1` removed',
      '2:36 `2` → `3`',
      '2:41 entry `!items` removed',
      '2:41 `!` dropped',
    ]);
    expect(switched.made.every((each) => each === true)).toBe(true);
    expect(switched.text).toContain('/* < */');
    expect(pick(() => false)(1, 1, [7])).toEqual([{ 0: false, 1: 2 }, false]);
    // `[1]` is then written over by the key `1`.
    expect(pick((id) => id === at('`0` → `1`'))(1, 1, [7])).toEqual([{ 1: 2 }, false]);
    expect(pick((id) => id === at('`<` → `<=`'))(1, 1, [7])).toEqual([{ 0: true, 1: 2 }, false]);
    expect(pick((id) => id === at('`!` dropped'))(1, 1, [7])).toEqual([{ 0: false, 1: 2 }, [7]]);
  });

  it('removes each entry and spread of an array alone, and none of an array that is itself an entry, a hole or a destructuring pattern', () => {
    const source = [
      'export function table(a, more, seen) {',
      '  const [first, , [second] = [7]] = [seen(a), , [seen(1), 2], { tags: [3] }];',
      '  return [[first, second], !a, a < 4, , a && first, 5, ...more];',
      '}',
      '',
    ].join('\n');
    const functions = (sourceCut(source, 'table.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const sites = fineSites('table.js', source, functions[0]!, functions);
    const switched = switchedText('table.js', source, sites.map((site, id) => ({ span: site, operator: site.operator, on: `on(${id})` })));
    const run = (text: string, change?: string) => {
      const seen: number[] = [];
      const table = new Function('on', `${text.replace('export ', '')}\nreturn table;`)((id: number) => sites[id]!.change === change) as (...given: unknown[]) => unknown[];
      return { made: table(6, [8, 9], (n: number) => (seen.push(n), n)), seen };
    };

    expect(sites.filter(({ operator }) => operator === 'entryRemoved').map(({ line, column, change }) => `${line}:${column} ${change}`)).toEqual([
      '2:31 entry `7` removed',
      '2:38 entry `seen(a)` removed',
      '2:49 entry `[seen(1), 2]` removed',
      '2:63 entry `{ tags: [3] }` removed',
      '2:72 entry `3` removed',
      '3:11 entry `[first, second]` removed',
      '3:28 entry `!a` removed',
      '3:32 entry `a < 4` removed',
      '3:41 entry `a && first` removed',
      '3:53 entry `5` removed',
      '3:56 spread `...more` removed',
    ]);
    expect(switched.made).toEqual(sites.map(() => true));
    const clean = run(switched.text);
    expect(clean.seen).toEqual([6, 1]);
    expect(Object.entries(clean.made)).toEqual([['0', [6, 1]], ['1', false], ['2', false], ['4', 6], ['5', 5], ['6', 8], ['7', 9]]);
    // Strictly, so a hole is told from an `undefined`.
    expect(clean).toStrictEqual(run(source));
    // As if it were never written: not evaluated, and those after it close up.
    for (const [entry, written] of [['entry `!a`', '!a, '], ['entry `a < 4`', 'a < 4, '], ['entry `5`', '5, '], ['spread `...more`', ', ...more']] as const) {
      expect(run(switched.text, `${entry} removed`)).toStrictEqual(run(source.replace(written, '')));
    }
    expect(run(switched.text, '`5` → `6`')).toStrictEqual(run(source.replace('5', '6')));
  });

  it('leaves alone an array handed to a call on `import.meta`, which a bundler reads as text, and none beside it', () => {
    const source = "export function pages(a) {\n  import.meta.hot?.accept(['./a.js']);\n  return [import.meta.glob(['./*.js', '!./b.js']), a.glob(['x'])];\n}\n";
    const functions = (sourceCut(source, 'pages.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');

    expect(fineSites('pages.js', source, functions[0]!, functions).filter(({ operator }) => operator === 'entryRemoved').map(({ change }) => change)).toEqual([
      "entry `import.meta.glob(['./*.js', '!./b.js'])` removed",
      "entry `a.glob(['x'])` removed",
      "entry `'x'` removed",
    ]);
  });

  it('takes a row out whole when a type or parentheses are written around it', () => {
    const source = "export function rows() {\n  return [['a'] as const, (['b']), <const>['c'], [['d']]!];\n}\n";
    const functions = (sourceCut(source, 'rows.ts', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    expect(fineSites('rows.ts', source, functions[0]!, functions).map(({ change }) => change)).toEqual([
      "entry `['a'] as const` removed",
      "entry `(['b'])` removed",
      "entry `<const>['c']` removed",
      "entry `[['d']]!` removed",
    ]);
  });

  it('removes a property named `__proto__` only where it defines one, computed or shorthand, and never where it sets the prototype', () => {
    const source = "export function make(a, __proto__) {\n  return [{ __proto__: a }, { ['__proto__']: a }, { __proto__ }];\n}\n";
    const functions = (sourceCut(source, 'make.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');

    expect(fineSites('make.js', source, functions[0]!, functions).map(({ line, column, change }) => `${line}:${column} ${change}`)).toEqual([
      '2:11 entry `{ __proto__: a }` removed',
      "2:29 entry `{ ['__proto__']: a }` removed",
      "2:31 property `'__proto__'` removed",
      '2:51 entry `{ __proto__ }` removed',
      '2:53 property `__proto__` removed',
    ]);
  });

  it('removes a call statement whose call a type wraps', () => {
    const source = 'export function go(run: () => void) {\n  run() as void;\n  run()!;\n  run() satisfies void;\n  <void>run();\n}\n';
    const functions = (sourceCut(source, 'go.ts', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');

    expect(fineSites('go.ts', source, functions[0]!, functions).map(({ line, change }) => `${line} ${change}`)).toEqual([
      '2 call removed',
      '3 call removed',
      '4 call removed',
      '5 call removed',
    ]);
  });

  it('nests a fine break inside a branch taken always whose condition it changes, so with every switch off the condition reads as written and the branch\'s switch alone takes it', () => {
    const source = 'export function step(n) {\n  if (n < 3) return n + 1;\n  return n;\n}\n';
    const blocks = sourceCut(source, 'step.js', 'presence')?.blocks ?? [];
    const branch = blocks.find(({ kind, guard }) => kind === 'branch' && guard?.taken === true)!;
    const sites = fineSites('step.js', source, blocks.find(({ kind }) => kind === 'function')!, blocks.filter(({ kind }) => kind === 'function'));
    const switched = switchedText('step.js', source, [
      ...sites.map((site, id) => ({ span: site, operator: site.operator, on: `on(${id})` })),
      { span: branch, operator: 'alwaysTaken' as const, on: `on(${sites.length})` },
    ]);
    const step = (on: (id: number) => boolean) =>
      (new Function('on', `${switched.text.replaceAll('export ', '')}\nreturn step;`) as (on: (id: number) => boolean) => (n: number) => number)(on);

    expect(switched.made.every((each) => each === true)).toBe(true);
    expect([0, 3, 5].map(step(() => false))).toEqual([1, 3, 5]);
    expect([0, 3, 5].map(step((id) => id === sites.length))).toEqual([1, 4, 6]);
  });

  it('leaves out a site whose switch would start a statement after a line it could join', () => {
    const source = 'export function go(a, b) {\n  const x = a\n  a < b ? x : b\n}\n';
    const functions = (sourceCut(source, 'go.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const sites = fineSites('go.js', source, functions[0]!, functions);
    const lessThan = sites.find(({ change }) => change === '`<` → `<=`')!;

    expect(switchedText('go.js', source, [{ span: lessThan, operator: lessThan.operator, on: 'on(0)' }]).made).toEqual([
      'it starts a statement after a line it could join, so its switch cannot go in front of it',
    ]);
  });

  it('reads the line before by its code, not by a `}` of a function inside it or a comment\'s `;`, and lets a block\'s or an arrow\'s own `}` end it', () => {
    const made = (before: string) => {
      const source = `export function go(a, b) {\n${before}\n  a < b ? a : b\n}\n`;
      const functions = (sourceCut(source, 'go.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
      const lessThan = fineSites('go.js', source, functions[0]!, functions).find(({ change }) => change === '`<` → `<=`')!;
      return switchedText('go.js', source, [{ span: lessThan, operator: lessThan.operator, on: 'on(0)' }]).made;
    };
    const joins = ['it starts a statement after a line it could join, so its switch cannot go in front of it'];

    expect(made('  const f = function () {}')).toEqual(joins);
    expect(made('  go(a) // done;')).toEqual(joins);
    // An arrow function is never called on the line after it, so its `}` ends the statement.
    expect(made('  if (a) b = () => {}')).toEqual([true]);
    expect(made('  if (a) {}')).toEqual([true]);
    expect(made('  go(a); // done')).toEqual([true]);
  });

  it('removes a call statement awaited or chained, breaks the code inside a type assertion and none of a type, and switches logical expressions whose right operand awaits', () => {
    const source = [
      'export async function go(a: number, load: () => Promise<number>) {',
      '  type Five = 5;',
      '  await load();',
      '  load?.();',
      '  const later = a < 1 && (async () => await load());',
      '  return (a > 0) as boolean && [await load(), () => a];',
      '}',
      '',
    ].join('\n');
    const functions = (sourceCut(source, 'go.ts', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
    const sites = fineSites('go.ts', source, functions.find(({ start }) => source.slice(start).startsWith('(a:'))!, functions);

    expect(sites.map(({ line, column, change, switched }) => [`${line}:${column} ${change}`, typeof switched('on') === 'string' ? switched('on') : true])).toEqual([
      ['3:3 call removed', true],
      ['4:3 call removed', true],
      ['5:19 `<` → `<=`', true],
      ['5:21 `1` → `2`', true],
      ['5:23 `&&` → `||`', true],
      ['6:13 `>` → `>=`', true],
      ['6:15 `0` → `1`', true],
      ['6:29 `&&` → `||`', true],
      ['6:33 entry `await load()` removed', true],
      ['6:47 entry `() => a` removed', true],
    ]);
  });
  it('reads a `.js`, `.mjs` or `.cjs` file with JSX as the region walk does, so a component returning an element gets its fine breaks, its region break and its switches', () => {
    const source = 'function Lock({ on }) {\n  if (on) return <div />;\n  return null;\n}\n';
    for (const path of ['lock.js', 'lock.mjs', 'lock.cjs']) {
      const [block] = (sourceCut(source, path, 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
      const sites = fineSites(path, source, block!, [block!]);

      expect(sites.map(({ line, change }) => `${line} ${change}`)).toEqual(['2 condition negated']);
      expect(switchedText(path, source, sites.map((site, id) => ({ span: site, operator: site.operator, on: `on(${id})` }))).made).toEqual([true]);
      expect(breakText(path, source, block!, 'returnsNothing')).toEqual({ text: 'function Lock({ on }) {\n\n\n}\n' });
    }
  });
  it('keeps the source type a `.cjs` or `.mjs` file is read in while it turns JSX on, so a CommonJS module that returns at its top still parses when broken', () => {
    const source = 'if (!process.env.ON) return;\nfunction twice(n) {\n  return n * 2;\n}\nmodule.exports = twice;\n';
    const [block] = (sourceCut(source, 'twice.cjs', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');

    expect(breakText('twice.cjs', source, block!, 'returnsNothing')).toEqual({ text: 'if (!process.env.ON) return;\nfunction twice(n) {\n\n}\nmodule.exports = twice;\n' });
  });
});
