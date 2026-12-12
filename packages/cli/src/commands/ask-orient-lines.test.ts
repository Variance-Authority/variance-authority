import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN } from '../exit.js';
import { orient } from '@variance-authority/help/tools';
import { ACCOUNTS, JAVA_MEMBERS, LIMITS, NESTED_MEMBERS } from './java-members.fixture.js';

/**
 * `variance ask orient --files <path>:<line>`, through the command a person
 * types: each line is answered with the declarations it is in, from the parse
 * `variance index` published, with no recording.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-orient-lines-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

/** `files` written and committed in a new checkout, which is where the test now stands. */
function repository(files: Readonly<Record<string, string>>): string {
  // The cache is keyed by the path the checkout is at, which a temporary directory's name is not on macOS.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-orient-lines-')));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const git = (args: readonly string[]): void => {
    execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  };
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the checkout']);
  process.chdir(root);
  return root;
}

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

describe('variance ask orient at a line', () => {
  it('names the declarations each line asked about is in, with no recording, in TypeScript and in Rust', async () => {
    repository({
      'package.json': JSON.stringify({ name: 'shop', private: true }),
      'src/cart.ts': [
        'export interface Cart {',
        '  total: number;',
        '  add(item: string): void;',
        '}',
        '',
        'export const limit = {',
        '  items: 10,',
        '};',
        '',
        'export class Basket {',
        '  lines: string[] = [];',
        '  total(): number {',
        '    return this.lines.length;',
        '  }',
        '}',
        '',
        'function first(): number {',
        '  const inner = () => 1;',
        '  return inner();',
        '}',
        '',
        'function second(): number {',
        '  return limit.items + first();',
        '}',
        '',
      ].join('\n'),
      'src/total.rs': 'pub fn total() -> u32 {\n    1\n}\n\n#[cfg(test)]\nmod tests {\n    fn fixture() {\n        let _ = 1;\n    }\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const answered = await run(['ask', 'orient', '--files', 'src/cart.ts:2,src/cart.ts:4,src/cart.ts:7,src/cart.ts:13,src/cart.ts:21,src/total.rs:2,src/total.rs:8', '--declarations']);

    expect(answered.code).toBe(EXIT_CLEAN);
    const lines = answered.out.split('\n');
    expect(lines.slice(0, 9)).toEqual([
      '2 files asked about:',
      '  src/cart.ts:2   shop',
      '  src/cart.ts:4   shop',
      '  src/cart.ts:7   shop',
      '  src/cart.ts:13  shop',
      '  src/cart.ts:21  shop',
      '  src/total.rs:2  shop',
      '  src/total.rs:8  shop',
      '',
    ]);
    expect(lines.slice(9, 18)).toEqual([
      'Lines asked about, from the source index:',
      '  src/cart.ts:2   in interface Cart > property total (line 2)',
      '  src/cart.ts:4   in interface Cart (lines 1–4)',
      '  src/cart.ts:7   in const limit (lines 6–8)',
      '  src/cart.ts:13  in class Basket > method total (lines 12–14)',
      '  src/cart.ts:21  at the top level of the module',
      '  src/total.rs:2  in function total (lines 1–3)',
      '  src/total.rs:8  in module tests > function tests::fixture (lines 7–9)',
      '',
    ]);
  });

  it('names declarations that share a line side by side, says a Python class line may be in a member, and leaves a changed file\'s lines unanswered', async () => {
    const root = repository({
      'package.json': JSON.stringify({ name: 'shop', private: true }),
      'src/props.ts': 'interface Props { name: string; onClick(): void }\nexport function a() {} export function b() {}\n',
      'src/cart.py': 'class Cart:\n    def total(self):\n        return 1\n',
      'src/moved.ts': 'export function moved() {\n  return 1;\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync(join(root, 'src/moved.ts'), '\n\nexport function moved() {\n  return 1;\n}\n');

    const answered = await run(['ask', 'orient', '--files', 'src/props.ts:1,src/props.ts:2,src/cart.py:3,src/moved.ts:4', '--declarations']);

    expect(answered.code).toBe(EXIT_CLEAN);
    const lines = answered.out.split('\n');
    const at = lines.indexOf('Lines asked about, from the source index:');
    expect(lines.slice(at, at + 6)).toEqual([
      'Lines asked about, from the source index:',
      '  src/props.ts:1  in interface Props > property name, method onClick (line 1)',
      '  src/props.ts:2  in function a, function b (line 2)',
      '  src/cart.py:3   in class Cart (lines 1–3); members are read from JavaScript and TypeScript files and Java top-level and member types only, so it may also be in a member of it',
      '  src/moved.ts:4  changed since the index parsed it, so its lines are not answered from that parse; `variance index` updates it',
      '',
    ]);
  });
});

describe('variance ask orient at a line, within a budget', () => {
  it.each([undefined, 'none'])('returns source and condition constants without choosing a size (%s)', async (budget) => {
    const root = repository({
      'package.json': JSON.stringify({ name: 'shop', private: true }),
      'src/cart.ts': 'const matcher = /hello/;\nexport function accepts(value: string) {\n  if (matcher.test(value)) return true;\n  return false;\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const answered = await run(['ask', 'orient', '--files', 'src/cart.ts:3', ...(budget === undefined ? [] : ['--budget=none'])]);
    expect(answered.code).toBe(EXIT_CLEAN);
    expect(answered.out).toContain('export function accepts(value: string)');
    expect(answered.out).toContain('const matcher = /hello/;');
    expect(answered.out).toContain('source initializer');
    expect(answered.out.trim()).toBe(orient.run(undefined, { files: ['src/cart.ts:3'], ...(budget === undefined ? {} : { budget }) }, { root }).trim());
    if (budget === undefined) {
      expect(answered.out).toMatch(/^Packed within 2000 tokens/u);
      expect(Math.ceil(answered.out.length / 4)).toBeLessThanOrEqual(2000);
    } else expect(answered.out).toMatch(/^Packed without a token limit/u);
  });

  it('removes output cuts with none while keeping stale source qualified', async () => {
    const constant = `const matcher = '${'x'.repeat(10000)}';`;
    const root = repository({
      'package.json': JSON.stringify({ name: 'shop', private: true }),
      'src/cart.ts': `${constant}\nexport function accepts(value: string) {\n  if (matcher.includes(value)) return true;\n  return false;\n}\n`,
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const bounded = await run(['ask', 'orient', '--files', 'src/cart.ts:3']);
    expect(bounded.out).not.toContain(constant);
    expect(Math.ceil(bounded.out.length / 4)).toBeLessThanOrEqual(2000);
    const unbounded = await run(['ask', 'orient', '--files', 'src/cart.ts:3', '--budget', 'none']);
    expect(unbounded.code).toBe(EXIT_CLEAN);
    expect(unbounded.out).toContain(constant);
    expect(unbounded.out).not.toContain('left out');
    writeFileSync(join(root, 'src/cart.ts'), '// moved\n');
    const stale = await run(['ask', 'orient', '--files', 'src/cart.ts:3', '--budget', 'none']);
    expect(stale.out).not.toContain('==>');
    expect(stale.out).toContain('changed since the index parsed it');
  });

  it('keeps mixed file and line requests structural', async () => {
    repository({ 'package.json': JSON.stringify({ name: 'shop', private: true }), 'src/cart.ts': 'export function total() { return 1; }\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const answer = await run(['ask', 'orient', '--files', 'src/cart.ts,src/cart.ts:1']);
    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toContain('Lines asked about, from the source index:');
    expect(answer.out).not.toContain('Packed within');
  });

  it('includes the constant bound by a condition and follows a local alias', async () => {
    repository({
      'package.json': JSON.stringify({ name: 'shop', private: true }),
      'src/cart.ts': 'const matcher = /hello/;\nexport function accepts(value: string) {\n  const alias = matcher;\n  if (alias.test(value)) return true;\n  return false;\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const answered = await run(['ask', 'orient', '--files', 'src/cart.ts:4', '--budget', '500']);

    expect(answered.code).toBe(EXIT_CLEAN);
    expect(answered.out).toContain('const matcher = /hello/;');
    expect(answered.out).toContain('condition constant matcher, source initializer');
    expect(Math.ceil(answered.out.length / 4)).toBeLessThanOrEqual(500);
  });

  const CART = ['export function total(lines: number[]): number {', '  let sum = 0;', '  for (const line of lines) sum += line;', '  return sum;', '}', ''].join('\n');

  it('answers with the text of the declaration holding the line instead of the map, and says why no neighbour is packed', async () => {
    repository({ 'package.json': JSON.stringify({ name: 'shop', private: true }), 'src/cart.ts': CART });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const answered = await run(['ask', 'orient', '--files', 'src/cart.ts:3', '--budget', '200']);

    expect(answered.code).toBe(EXIT_CLEAN);
    const lines = answered.out.split('\n');
    // The whole answer counts: its characters and the last newline, over four.
    expect(lines[0]).toBe(`Packed within 200 tokens, estimated as characters over four: ${Math.ceil((answered.out.trimEnd().length + 1) / 4)} used.`);
    expect(answered.out).toContain(`==> src/cart.ts:1-5  function total, holding line 3 <==\n${CART.split('\n').slice(0, 5).join('\n')}\n`);
    expect(answered.out).toMatch(/src\/cart\.ts:3: no recorded neighbour or case is packed: /u);
    expect(answered.out).not.toContain('files asked about');
  });

  it('gives a file changed since indexing no text, and says why', async () => {
    const root = repository({ 'package.json': JSON.stringify({ name: 'shop', private: true }), 'src/cart.ts': CART });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync(join(root, 'src/cart.ts'), `// moved\n${CART}`);

    const answered = await run(['ask', 'orient', '--files', 'src/cart.ts:3', '--budget', '100']);

    expect(answered.out).not.toContain('==> ');
    expect(answered.out).toContain('Not packed:\n  src/cart.ts:3  line 3: changed since the index parsed it, so its lines may have moved; `variance index` updates it');
  });

  it('refuses a budget that is not a whole number of tokens, a file without a line, a budget without files, and a budget with `--declarations`', async () => {
    repository({ 'package.json': JSON.stringify({ name: 'shop', private: true }), 'src/cart.ts': CART });

    expect((await run(['ask', 'orient', '--files', 'src/cart.ts:3', '--budget', '0'])).err).toContain('--budget is how many tokens to pack and must be a positive whole number, not `0`');
    expect((await run(['ask', 'orient', '--files', 'src/cart.ts', '--budget', '100'])).err).toContain('each file is given as `<path>:<line>`, and `src/cart.ts` names none');
    expect((await run(['ask', 'orient', '--budget', '100'])).err).toContain('`--budget` packs the text around lines given with `--files`');
    expect((await run(['ask', 'orient', '--files', 'src/cart.ts:3', '--budget', '100', '--declarations'])).err).toContain('`--budget` limits source at lines; `--declarations` requests a structural map');
  });
});

describe('variance ask orient in a Java file', () => {
  it('lists the members of a class, and packs the method holding a line rather than the class', async () => {
    repository(JAVA_MEMBERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const listed = await run(['ask', 'orient', '--files', ACCOUNTS, '--declarations']);
    expect(listed.code).toBe(EXIT_CLEAN);
    expect(listed.out).not.toContain('the index reads members from');
    expect(listed.out).toMatch(/^ +5 {2}private final String ledgerName = "main";$/mu);
    expect(listed.out).toMatch(/^ +7 {2}public void closeAndSettle\(String id\) \{$/mu);

    const packed = await run(['ask', 'orient', '--files', `${ACCOUNTS}:8`]);
    expect(packed.code).toBe(EXIT_CLEAN);
    expect(packed.out).toContain(`==> ${ACCOUNTS}:7-9  method closeAndSettle, holding line 8 <==`);
    expect(packed.out).not.toContain('class Accounts, holding line 8');
  });

  it('packs the method of a nested class holding a line, rather than either class', async () => {
    repository(NESTED_MEMBERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const packed = await run(['ask', 'orient', '--files', `${LIMITS}:9`]);
    expect(packed.code).toBe(EXIT_CLEAN);
    expect(packed.out).toContain(`==> ${LIMITS}:8-10  method clamp, holding line 9 <==`);
    expect(packed.out).not.toContain('class Limits, holding line 9');
    expect(packed.out).not.toContain('class PagedReadLimits, holding line 9');
    expect(packed.out).not.toContain('nested in another');
  });
});
