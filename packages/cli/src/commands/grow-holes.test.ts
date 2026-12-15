// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { block, growFixture, INDEX, PAY } from './grow.fixture.js';

/**
 * `variance grow` over a file whose functions do what no test can see: each is
 * an unguarded row whose move is `expose`, never a test to write.
 */

const { checkout, grow } = growFixture();

const TALLY = 'packages/a/src/tally.ts';

interface Row {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly move: string;
  readonly unobserved?: readonly { readonly effect: string; readonly expose: string }[];
}

const json = async (root: string, ...argv: string[]) => {
  const { code, out, err } = await grow(root, ...argv, '--format', 'json');
  expect(err).toBe('');
  expect(code).toBe(0);
  return JSON.parse(out) as { unguarded: Row[]; effectsUnread?: { file: string; reason: string }[]; counts: Record<string, number> };
};

/**
 * A checkout whose later commit adds `tally.ts` as `lines`, and `add`'s other files, each function a region of the
 * record no case entered; `edited` is committed after the record.
 */
const tallied = (
  lines: readonly string[], functions: readonly (readonly [string, number, number])[],
  options: {
    readonly unreadSuite?: string; readonly add?: Readonly<Record<string, string>>; readonly edited?: Readonly<Record<string, string>>;
    readonly ranOver?: string; readonly uncommitted?: true;
  } = {},
) => {
  const index = { ...INDEX, modules: [...INDEX.modules, { file: TALLY, blocks: functions.map(([name, from, to]) => block(name, from, to, [])) }] };
  return checkout({
    ...(options.unreadSuite === undefined ? {} : { suites: { unit: INDEX, [options.unreadSuite]: null } }),
    later: { pay: PAY, add: { ...options.add, [TALLY]: [...lines, ''].join('\n') }, suites: { unit: index } },
    ...(options.edited === undefined ? {} : { edited: options.edited }),
    ...(options.ranOver === undefined ? {} : { ranOver: { [TALLY]: options.ranOver } }),
    ...(options.uncommitted === undefined ? {} : { uncommitted: options.uncommitted }),
  } as Parameters<typeof checkout>[0]);
};

describe('variance grow, observability holes', () => {
  it('names a region whose only effect no test can see with the move `expose` and what would expose it, and offers it no test', async () => {
    const root = await tallied([
      'let total = 0;',
      'export function sum(a: number, b: number): number {',
      '  return a + b;',
      '}',
      'export function add(n: number): void {',
      '  total += n;',
      '}',
      'export function tick(): void {',
      "  if (Date.now() % 2) throw new Error('odd');",
      '}',
      'export function roll(): void {',
      "  if (Math.random() > 0.5) throw new Error('heads');",
      '}',
      'export async function ping(): Promise<void> {',
      "  await fetch('/ping');",
      '}',
    ], [['sum', 2, 4], ['add', 5, 7], ['tick', 8, 10], ['roll', 11, 13], ['ping', 14, 16]]);
    const answer = await json(root, '--file', TALLY);
    const { out } = await grow(root, '--file', TALLY);

    expect(answer.unguarded).toEqual([
      expect.objectContaining({ name: 'sum', kind: 'unwalked', move: 'pin' }),
      expect.objectContaining({ name: 'add', move: 'expose', unobserved: [{ effect: 'module-state', expose: 'return' }] }),
      expect.objectContaining({ name: 'tick', move: 'expose', unobserved: [{ effect: 'clock', expose: 'argument' }] }),
      expect.objectContaining({ name: 'roll', move: 'expose', unobserved: [{ effect: 'random', expose: 'argument' }] }),
      expect.objectContaining({ name: 'ping', move: 'expose', unobserved: [{ effect: 'fetch', expose: 'argument' }] }),
    ]);
    expect(answer).not.toHaveProperty('holes');
    expect(out).toMatch(/^Observability holes: .*\n {2}[0-9a-f]{10} packages\/a\/src\/tally\.ts:5-7 unwalked function add, package a, area, expose\n {4}no case runs it\n {4}writes module state and returns nothing: return the value it writes$/mu);
    expect(out).toContain('    reads the clock directly: take the clock as a function argument\n');
    expect(out.trimEnd().split('\n').at(-1)).toBe('regions 5: unwalked 5, observability holes 4');
  });

  it('names every effect of a function that has several', async () => {
    const root = await tallied(['let last = 0;', 'export function stamp(): void {', '  last = Date.now();', '}'], [['stamp', 2, 4]]);
    const answer = await json(root, '--file', TALLY);
    const { out } = await grow(root, '--file', TALLY);

    expect(answer.unguarded).toEqual([
      expect.objectContaining({ name: 'stamp', move: 'expose', unobserved: [{ effect: 'module-state', expose: 'return' }, { effect: 'clock', expose: 'argument' }] }),
    ]);
    expect(out).toContain('    no case runs it\n    writes module state and returns nothing: return the value it writes\n    reads the clock directly: take the clock as a function argument\n');
  });

  it.each([
    ['performance.now()', 'clock'],
    ['crypto.getRandomValues(new Uint8Array(4))', 'random'],
    ['crypto.randomUUID()', 'random'],
  ])('names %s as a direct read of the %s', async (read, effect) => {
    const root = await tallied(['export function draw(): void {', `  ${read};`, '}'], [['draw', 1, 3]]);

    expect((await json(root, '--file', TALLY)).unguarded).toEqual([expect.objectContaining({ name: 'draw', move: 'expose', unobserved: [{ effect, expose: 'argument' }] })]);
  });

  it('keeps a write a test can see, through an export or a function that returns it, a test to write', async () => {
    const root = await tallied([
      'export let total = 0;',
      'export function add(n: number): void {',
      '  total += n;',
      '}',
      'const cache: Record<string, number> = {};',
      'export function prime(k: string): void {',
      '  cache[k] = 1;',
      '}',
      'export function has(k: string): boolean {',
      '  return k in cache;',
      '}',
    ], [['add', 2, 4], ['prime', 6, 8], ['has', 9, 11]]);

    expect((await json(root, '--file', TALLY)).unguarded.map((row) => [row.name, row.move])).toEqual([['add', 'pin'], ['prime', 'pin'], ['has', 'pin']]);
  });

  it('keeps under Unknown a hole the record cannot place, with what the record says of it and the move that exposes it', async () => {
    const root = await tallied(['let total = 0;', 'export function add(n: number): void {', '  total += n;', '}'], [['add', 2, 4]], { unreadSuite: 'integration' });
    const { out } = await grow(root, '--file', TALLY);

    expect(out).toMatch(/^Unknown: .*\nNo line of 1 of them was read from integration: .*\n {2}[0-9a-f]{10} packages\/a\/src\/tally\.ts:2-4 unknown function add, package a, area, expose\n {4}no case runs it in the records read; no line of it was read from integration, whose cases may run it\n {4}writes module state and returns nothing: return the value it writes$/mu);
    expect(out).not.toContain('Observability holes:');
  });

  it('says it could not read what a file\'s functions do, and why, rather than say none is a hole', async () => {
    const root = await tallied(['export function add(n: number): void {', '  total += n;;;', '}', 'export const = ;'], [['add', 1, 3]]);
    const answer = await json(root, '--file', TALLY);
    const { out } = await grow(root, '--file', TALLY);

    expect(answer.effectsUnread).toEqual([{ file: TALLY, reason: 'it does not parse' }]);
    expect(out).toContain(`\nEffects not read: ${TALLY}: it does not parse, so a row of it may be an observability hole offered as a test.\n`);
  });

  it('reads what a function does in the text the record was cut from, not in a later one that added a sibling reading the state', async () => {
    const lines = ['let total = 0;', 'export function add(n: number): void {', '  total += n;', '}'];
    const root = await tallied(lines, [['add', 2, 4]], { edited: { [TALLY]: [...lines, 'export function current(): number {', '  return total;', '}', ''].join('\n') } });

    expect((await json(root, '--file', TALLY)).unguarded).toEqual([expect.objectContaining({ name: 'add', move: 'expose', unobserved: [{ effect: 'module-state', expose: 'return' }] })]);
  });

  it('reads what a function does in the text its record ran over, the checkout\'s uncommitted one, not the commit\'s', async () => {
    const committed = ['let total = 0;', 'export function add(n: number): void {', '  total += n;', '}'];
    const ran = ['let total = 0;', 'export function add(n: number): number {', '  total += n;', '  return total;', '}', ''].join('\n');
    const root = await tallied(committed, [['add', 2, 5]], { ranOver: ran, uncommitted: true });
    const answer = await json(root, '--file', TALLY);

    expect(answer.unguarded).toEqual([expect.objectContaining({ name: 'add', move: 'pin' })]);
    expect(answer.effectsUnread).toEqual([]);
  });

  it('says it could not read what a file\'s functions do when no text it holds is the one its record ran over, rather than read the commit\'s', async () => {
    const committed = ['let total = 0;', 'export function add(n: number): void {', '  total += n;', '}'];
    const ran = ['let total = 0;', 'export function add(n: number): number {', '  total += n;', '  return total;', '}', ''].join('\n');
    const root = await tallied(committed, [['add', 2, 5]], { ranOver: ran });
    const answer = await json(root, '--file', TALLY);

    expect(answer.unguarded).toEqual([expect.objectContaining({ name: 'add', move: 'pin' })]);
    expect(answer.effectsUnread).toEqual([{ file: TALLY, reason: 'the text its record ran over is neither in the checkout, at the record\'s commit, nor kept' }]);
  });

  it('counts a read handed to an import of the repository\'s own source as shown, and one handed to a package as not', async () => {
    const root = await tallied([
      "import { log } from 'pino';",
      "import { note } from './note';",
      'export function packaged(): void {',
      '  log(Date.now());',
      '}',
      'export function own(): void {',
      '  note(Date.now());',
      '}',
    ], [['packaged', 3, 5], ['own', 6, 8]], { add: { 'packages/a/src/note.ts': 'export function note(at: number): void {\n  void at;\n}\n' } });

    expect((await json(root, '--file', TALLY)).unguarded.map((row) => [row.name, row.move])).toEqual([['packaged', 'expose'], ['own', 'pin']]);
  });

  it('says nothing of the effects of a file under `--since` that is not a module', async () => {
    const root = await checkout({ refundEdited: true });
    const answer = await json(root, '--since', 'HEAD~1');
    const { out } = await grow(root, '--since', 'HEAD~1');

    expect(answer.effectsUnread).toEqual([]);
    expect(out).not.toContain('Effects not read');
  });
});
