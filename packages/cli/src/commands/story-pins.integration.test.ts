import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { main } from '../bin.js';

/**
 * Every reading `variance story` gives, pinned to the bytes it answers with, on
 * the stories a real run of Vitest writes over a workspace of two packages. The
 * readings are drawn wherever the reader lives; these pins hold what a reader
 * is told, whatever draws it.
 */

const repository = resolve(import.meta.dirname, '../../../..');
const vitest = dirname(createRequire(import.meta.url).resolve('vitest/package.json'));

/** Modules the wide case loads, each with one function: enough files that the coarsest drawing is cut to fit. */
const WIDE = 120;

/** Rounds of the walk in the longest case: two steps each, past what one call's arguments hold when a line a step is spread into one. */
const FARTHEST = 100_000;

const FILES: Record<string, string> = {
  '.gitignore': 'node_modules/\n',
  'package.json': '{ "type": "module", "private": true }\n',
  'vitest.config.js': [
    "import { withTestSelection } from '@variance-authority/sense/vitest';",
    "export default withTestSelection({ test: { include: ['packages/*/src/*.test.js'] } });",
    '',
  ].join('\n'),
  'packages/ui/package.json': '{ "name": "ui", "type": "module" }\n',
  'packages/ui/src/format.js': [
    'export function money(cents) {',
    '  if (cents < 0) return `-${money(-cents)}`;',
    '  return `$${(cents / 100).toFixed(2)}`;',
    '}',
    'export function label(kind) {',
    '  switch (kind) {',
    "    case 'sale': return 'Sale';",
    "    case 'new': return 'New';",
    "    default: return '';",
    '  }',
    '}',
    'export const pad = (text, width) => text.padStart(width);',
    '',
  ].join('\n'),
  'packages/ui/src/wide.js': Array.from({ length: WIDE }, (_, at) => `import { part${at} } from './wide/part${at}.js';`)
    .concat(['export function wide() {', `  return [${Array.from({ length: WIDE }, (_, at) => `part${at}()`).join(', ')}].length;`, '}', ''])
    .join('\n'),
  'packages/app/package.json': '{ "name": "app", "type": "module" }\n',
  'packages/app/src/wide.js': Array.from({ length: WIDE }, (_, at) => `import { part${at} } from './wide/part${at}.js';`)
    .concat(['export function wider() {', `  return [${Array.from({ length: WIDE }, (_, at) => `part${at}()`).join(', ')}].length;`, '}', ''])
    .join('\n'),
  'packages/app/src/plain.test.js': [
    "import { expect, test } from 'vitest';",
    "import { total } from './cart.js';",
    "test('totals untold', () => expect(total([{ cents: 1 }])).toBe(1));",
    '',
  ].join('\n'),
  'packages/app/src/cart.js': [
    "import { label, money, pad } from '../../ui/src/format.js';",
    'export function total(items) {',
    '  let sum = 0;',
    '  for (const item of items) {',
    '    if (item.free) continue;',
    '    sum += item.cents;',
    '  }',
    '  return sum;',
    '}',
    'export function receipt(items) {',
    '  const rows = items.map((item) => `${pad(label(item.kind), 4)} ${money(item.cents)}`);',
    "  console.log('receipt', rows.length);",
    '  return rows;',
    '}',
    'export function grid(rows, columns) {',
    '  let cells = 0;',
    '  for (let row = 0; row < rows; row += 1) {',
    '    let column = 0;',
    '    while (column < columns) {',
    '      cells += cell(row, column);',
    '      column += 1;',
    '    }',
    '  }',
    '  return cells;',
    '}',
    'function cell(row, column) {',
    '  return (row + column) % 2;',
    '}',
    'export function parse(text) {',
    '  try {',
    '    return JSON.parse(text);',
    '  } catch {',
    "    console.log('dom added <p>not json</p>');",
    '    return undefined;',
    '  } finally {',
    "    console.log('parsed');",
    '  }',
    '}',
    'export async function later(value) {',
    '  await Promise.resolve();',
    '  return value;',
    '}',
    /** A walk whose steps never repeat within a fold's reach: every `n` calls a different one of seventy functions. */
    ...Array.from({ length: 70 }, (_, at) => `function step${at}(n) { return n + ${at}; }`),
    `const steps = [${Array.from({ length: 70 }, (_, at) => `step${at}`).join(', ')}];`,
    'export function walk(count) {',
    '  let sum = 0;',
    '  for (let at = 0; at < count; at += 1) sum = steps[at % steps.length](sum);',
    '  return sum;',
    '}',
    '',
  ].join('\n'),
  'packages/app/src/cart.test.js': [
    "import { beforeEach, expect, test } from 'vitest';",
    "import { grid, later, parse, receipt, total, walk } from './cart.js';",
    "import { wide } from '../../ui/src/wide.js';",
    "import { wider } from './wide.js';",
    'let ready = false;',
    'beforeEach(() => { ready = true; });',
    "test('totals', () => expect(total([{ cents: 100 }, { cents: 50, free: true }, { cents: 25 }])).toBe(125));",
    "test('prints a receipt', () => expect(receipt([{ kind: 'sale', cents: 100 }, { kind: 'new', cents: -5 }, { kind: 'x', cents: 1 }])).toHaveLength(3));",
    "test('fills a grid', () => expect(grid(4, 3)).toBe(6));",
    "test('parses', () => { expect(parse('{}')).toEqual({}); expect(parse('{')).toBeUndefined(); });",
    "test('waits', async () => expect(await later(ready)).toBe(true));",
    "test('throws', () => { total([{ cents: 1 }]); throw new Error('stopped'); });",
    "test('walks', () => expect(walk(400)).toBeGreaterThan(0));",
    "test('walks far', () => expect(walk(1500)).toBeGreaterThan(0));",
    "test('walks farthest', () => expect(walk(" + FARTHEST + ')).toBeGreaterThan(0));',
    "test('goes wide', () => expect(wide()).toBe(" + WIDE + '));',
    "test('goes wider', () => expect(wider()).toBe(" + WIDE + '));',
    "test('goes widest', () => expect(wider() + wide()).toBe(" + 2 * WIDE + '));',
    '',
  ].join('\n'),
};
for (let at = 0; at < WIDE; at += 1) {
  FILES[`packages/ui/src/wide/part${at}.js`] = `export function part${at}() { return ${at}; }\n`;
  FILES[`packages/app/src/wide/part${at}.js`] = `export function part${at}() { return ${at}; }\n`;
}

/** The readings pinned for each case, as the flags that ask for them. */
const ZOOMS: Record<string, readonly string[]> = {
  plain: [],
  whole: ['--whole'],
  around: ['--around', '3'],
  in: ['--in', 'packages/app/src/cart.js'],
  package: ['--package', 'ui'],
  page: ['--page', 'not json'],
  repeats: ['--repeats'],
};

const CASES = ['totals', 'prints a receipt', 'fills a grid', 'parses', 'waits', 'throws', 'walks', 'walks far', 'goes wide', 'goes wider', 'goes widest'];

/** Readings left unpinned, where every step of a long case would pin megabytes and say nothing `walks` does not. */
const UNPINNED = new Set(['walks far.whole']);

describe('every reading `variance story` gives, on the stories a run of Vitest wrote', () => {
  let root: string;
  const command = [process.execPath, join(vitest, 'vitest.mjs'), 'run'];
  const record = (label: string) =>
    execFileSync(command[0]!, [...command.slice(1), 'packages/app/src/cart.test.js'], { cwd: root, stdio: 'pipe', env: { ...process.env, VARIANCE_AUTHORITY_STORY: label } });
  /** What `story` answers to `asked`, with what changes from run to run, the checkout and the times written, made one. */
  const answer = async (asked: readonly string[]): Promise<string> => {
    let out = '';
    let err = '';
    const code = await main(['story', ...asked, '--root', root], { out: (text) => (out += text), err: (text) => (err += text) });
    return `exit ${code}\n${(out + err)
      .replaceAll(root, '<root>')
      .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/gu, '<written>')
      .replace(/"written": \d+/gu, '"written": 0')
      // An explanation is the record's, which times each statement and the machine as it ended.
      .replace(/\d+(?:\.\d+)? (?:ms|µs|s|MiB)\b/gu, '<n>')
      .replace(/(?<= {2,})\d+%/gu, '<n>%')
      .replace(/load \d+(?:\.\d+)?/gu, 'load <n>')
      .replace(/"(duration|time|durationMs|ms|load|rss|free|share)": [\d.]+/gu, '"$1": 0')}`;
  };
  const pin = (name: string) => join(import.meta.dirname, '__pins__', `${name.replaceAll(' ', '-')}`);

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'va-story-pins-')));
    mkdirSync(join(root, 'node_modules', '@variance-authority'), { recursive: true });
    symlinkSync(vitest, join(root, 'node_modules', 'vitest'));
    symlinkSync(join(repository, 'packages/sense'), join(root, 'node_modules', '@variance-authority', 'sense'));
    for (const [file, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    }
    execFileSync('git', ['init', '-q'], { cwd: root });
    // Two runs under two labels, so a reading is the newest of two and the labels compare.
    try { record('one'); } catch { /* `throws` fails the run, by design */ }
    try { record('two'); } catch { /* as above */ }
    // A case run with no story asked for, so a reading of it is explained from the record.
    execFileSync(command[0]!, [...command.slice(1), 'packages/app/src/plain.test.js'], { cwd: root, stdio: 'pipe', env: { ...process.env, VARIANCE_AUTHORITY_STORY: '' } });
  }, 120_000);

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  for (const name of CASES) {
    for (const [zoom, flags] of Object.entries(ZOOMS)) {
      if (UNPINNED.has(`${name}.${zoom}`)) continue;
      it(`pins \`${name}\` read ${zoom}`, async () => {
        for (const format of ['text', 'json']) {
          await expect(await answer(['--name', name, '--label', 'two', ...flags, '--format', format])).toMatchFileSnapshot(pin(`${name}.${zoom}.${format}`));
        }
      });
    }
  }

  it('answers a case of two hundred thousand steps, in text under the budget and in json', async () => {
    for (const format of ['text', 'json']) {
      let out = '';
      const code = await main(['story', '--name', 'walks farthest', '--label', 'two', '--root', root, '--format', format], { out: (text) => (out += text), err: (text) => (out += text) });
      expect(out.slice(0, 2000)).not.toMatch(/RangeError|failed/u);
      expect(code).toBe(0);
      if (format === 'text') {
        expect(out.length).toBeLessThan(5000);
        expect(out).toContain(`goes through 1 file in ${2 * FARTHEST + 1} steps`);
      } else expect(JSON.parse(out)).toMatchObject({ steps: 2 * FARTHEST + 1, finer: { level: 'declarations' } });
    }
  }, 60_000);

  it('pins the readings across cases: the list, the labels compared, a case compared, growth and amplifiers', async () => {
    const asked: Record<string, readonly string[]> = {
      list: [],
      'compare-labels': ['--compare', 'one,two'],
      'compare-case': ['--name', 'totals', '--compare', 'one,two'],
      'compare-cases': ['--name', 'walks', '--name', 'walks far', '--label', 'two'],
      growth: ['--file', 'packages/app/src/cart.test.js', '--label', 'two', '--growth'],
      amplifiers: ['--file', 'packages/app/src/cart.test.js', '--label', 'two', '--amplifiers'],
      outcome: ['--name', 'throws', '--compare', 'outcome'],
      explained: ['--name', 'totals untold'],
    };
    for (const [name, flags] of Object.entries(asked)) {
      for (const format of ['text', 'json']) {
        await expect(await answer([...flags, '--format', format])).toMatchFileSnapshot(pin(`run.${name}.${format}`));
      }
    }
  });
});
