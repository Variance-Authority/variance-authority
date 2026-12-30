import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JourneysAround, JourneysCall, JourneysFile } from '@variance-authority/sense/journeys';
import type { LineHeld } from '@variance-authority/sense/orient';
import type { PackAsk } from './orient-budget.js';

/**
 * What `orient --budget` gathers around a line, from readings held without a
 * recording: the journeys answer is the one the addon would hand over, and the
 * three addon reads it asks after it — where the case's journeys go, which
 * files moved since the recording, the case's body — answer as stubs, so what
 * is pinned is which neighbours are kept, in what order, and which get text.
 */

const sense = vi.hoisted(() => ({
  pathsThrough: vi.fn(),
  linesThen: vi.fn(),
  caseBody: vi.fn(),
}));

vi.mock('@variance-authority/sense/journeys', async (actual) => ({ ...(await actual<object>()), ...sense }));

const { budgetAsks } = await import('./orient-budget-read.js');
const { packWithin } = await import('./orient-budget.js');
const senseNames = await import('@variance-authority/sense/names');

let root: string;

function write(path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

const call = (name: string | null, file: string | null, line: number | null, end: number | null, cases: number, known = 'observed'): JourneysCall => ({ name, file, line, end, cases, known });

/** `linesThen`, answering each file it is asked of. */
const answering = (one: (file: string) => object) => (_root: string, _commit: string, asked: readonly { readonly file: string }[]) => asked.map(({ file }) => one(file));

const FLOWS = { through: 0, placed: 0, distinct: 0, top: [] } as const;

function asked(callers: readonly JourneysCall[], goes: readonly JourneysCall[]): JourneysFile {
  return {
    file: 'src/b.ts',
    line: 4,
    recorded: true,
    cases: 9,
    writtenSince: false,
    blocks: [],
    moreBlocks: 0,
    callers: [],
    moreCallers: 0,
    goes: [],
    moreGoes: 0,
    focus: { name: 'b', kind: 'function', line: 3, end: 6, cases: 9, loaded: false, placedIn: 9, callers, moreCallers: 0, goes, moreGoes: 0, inner: [], moreInner: 0 },
    flows: FLOWS,
  };
}

const HELD: readonly LineHeld[] = [{ file: 'src/b.ts', line: 4, read: true, changed: false, holders: [{ name: 'b', kind: 'function', line: 3, end: 6, depth: 0 }] }];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'va-orient-budget-'));
  write('src/a.ts', 'export function a() {\n  return b();\n}\n');
  write('src/b.ts', "import { c } from './c.js';\n\nexport function b() {\n  const inner = () => c();\n  return inner();\n}\n");
  write('src/c.ts', 'export function c() {\n  return 1;\n}\n');
  write('test/b.test.ts', "import { a } from '../src/a.js';\n\nit('runs a', () => {\n  a();\n});\n");
  sense.linesThen.mockImplementation(answering((file) => ({ changed: file === 'src/c.ts', lines: [] })));
  sense.caseBody.mockReturnValue({ line: 3, end: 5 });
  sense.pathsThrough.mockReturnValue({
    cases: 9,
    paths: [
      { cases: 6, files: 1, entered: [], median: 9, passage: true, smallest: { case: 0, id: 'large', file: 'test/b.test.ts', name: 'runs everything', blocks: 9 } },
      { cases: 3, files: 1, entered: [], median: 3, passage: false, smallest: { case: 1, id: 'small', file: 'test/b.test.ts', name: 'runs a', blocks: 3 } },
    ],
  });
});

describe('the items packed around a line', () => {
  it.each([new Error('condition reader unavailable'), 'condition reader unavailable'])('qualifies a failed condition continuation while retaining source (%s)', (failure) => {
    const binding = vi.spyOn(senseNames, 'conditionDefinitions').mockImplementationOnce(() => { throw failure; });
    try {
      const asks = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, 'nothing is recorded');
      const answer = packWithin(asks, 1000);
      expect(answer).toContain('export function b()');
      expect(answer).toContain('condition reader unavailable');
      expect(binding).toHaveBeenCalledOnce();
    } finally {
      binding.mockRestore();
    }
  });

  it('keeps the asked declaration ahead of unresolved condition qualifications', () => {
    const body = 'export function b() {\n  if (first || second || third) return true;\n  return false;\n}';
    write('src/b.ts', `import { first, second, third } from './flags';\n\n${body}\n`);
    const asks = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, 'nothing is recorded');
    const answer = packWithin(asks, 130);

    expect(answer).toContain(body);
    expect(Math.ceil((answer.length + 1) / 4)).toBeLessThanOrEqual(130);
  });

  it('carry the scoped constant that decides a condition without a recording', () => {
    write('src/b.ts', "const matcher =\n  /hello/;\nexport function b(value: string) {\n  if (matcher.test(value)) return true;\n  return false;\n}\n");
    const asks = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, 'nothing is recorded');
    const answer = packWithin(asks, 1000);

    expect(answer).toContain('const matcher =\n  /hello/;');
    expect(answer).toContain('source initializer');
    expect(Math.ceil((answer.length + 1) / 4)).toBeLessThanOrEqual(1000);
  });

  it('give a line past the end of its file no text, and say how many lines the file has', () => {
    const held: readonly LineHeld[] = [{ file: 'src/b.ts', line: 40, read: true, changed: false, holders: [] }];
    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:40', file: 'src/b.ts', line: 40 }], held, 'no suite has prepared journeys');

    expect(ask?.target).toEqual({ file: 'src/b.ts', line: 40, end: 40, role: 'line 40, at the top level of the module', unread: 'the file has 6 lines' });
  });

  it('are the declaration, the observed callers and callees most cases first, one nested in it included for the packing to judge, then the smallest journey\'s case', () => {
    const journeys: readonly JourneysAround[] = [
      {
        answer: {
          cases: 9,
          commit: 'abcdef0123456',
          files: [
            asked(
              [call('a', 'src/a.ts', 1, 3, 5), call(null, null, null, null, 9, 'test'), call('z', 'src/z.ts', 1, 2, 9, 'static')],
              [call('c', 'src/c.ts', 1, 3, 7), call('b/inner', 'src/b.ts', 4, 4, 9)],
            ),
          ],
        },
      },
    ];

    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys);

    expect(ask?.target).toEqual({
      file: 'src/b.ts',
      line: 3,
      end: 6,
      role: 'function b, holding line 4',
      holds: 4,
      text: ['export function b() {', '  const inner = () => c();', '  return inner();', '}'],
    });
    expect(ask?.around).toEqual([
      { file: 'src/b.ts', line: 4, end: 4, role: 'callee b/inner, called in 9 cases', text: ['  const inner = () => c();'] },
      { file: 'src/c.ts', line: 1, end: 3, role: 'callee c, called in 7 cases', unread: 'changed since the recording at abcdef012, so its recorded lines may have moved' },
      { file: 'src/a.ts', line: 1, end: 3, role: 'caller a, calling it in 5 cases', text: ['export function a() {', '  return b();', '}'] },
      { file: 'test/b.test.ts', line: 3, end: 5, role: 'case `runs a`, which ran the line', text: ["it('runs a', () => {", '  a();', '});'] },
    ]);
    expect(sense.pathsThrough).toHaveBeenCalledWith(root, { file: 'src/b.ts', line: 4 }, undefined);
    expect(sense.linesThen.mock.calls.map(([, , asked]) => asked.map(({ file }: { file: string }) => file))).toEqual([['src/a.ts', 'src/c.ts', 'src/b.ts'], ['test/b.test.ts']]);
    expect(sense.caseBody).toHaveBeenCalledWith(root, 'test/b.test.ts', 'runs a');
  });

  it('name a case whose test file changed since the recording instead of packing its body, which may not be the one that ran', () => {
    sense.linesThen.mockImplementation(answering((file) => ({ changed: file === 'test/b.test.ts', lines: [] })));
    const journeys: readonly JourneysAround[] = [{ answer: { cases: 9, commit: 'abcdef0123456', files: [asked([], [])] } }];

    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys);

    expect(ask?.around).toEqual([]);
    expect(ask?.notes).toEqual(['case `runs a` in test/b.test.ts ran the line, and its body is not packed, as the one in the checkout may not be the one that ran: changed since the recording at abcdef012, so its recorded lines may have moved']);
    expect(sense.caseBody).not.toHaveBeenCalled();
  });

  it('count the callers and callees the journeys did not list, rather than leaving them out silently', () => {
    const file = asked([call('a', 'src/a.ts', 1, 3, 5)], []);
    const journeys: readonly JourneysAround[] = [{ answer: { cases: 9, commit: 'abcdef0123456', files: [{ ...file, focus: { ...file.focus!, moreCallers: 3, moreGoes: 1 } }] } }];

    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys);

    expect(ask?.notes).toEqual(['3 more callers and 1 more callee the journeys did not list']);
  });

  it('give a neighbour whose file is not in the checkout, or whose recorded lines git could not place, no text, and say why', () => {
    sense.linesThen.mockImplementation(answering((file) => ({ changed: false, lines: [], ...(file === 'src/c.ts' ? { unplaced: 'the file was renamed' } : {}) })));
    const journeys: readonly JourneysAround[] = [{ answer: { cases: 9, commit: 'abcdef0123456', files: [asked([call('gone', 'src/gone.ts', 1, 2, 4)], [call('c', 'src/c.ts', 1, 3, 7)])] } }];

    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys);

    expect(ask?.around.slice(0, 2)).toEqual([
      { file: 'src/c.ts', line: 1, end: 3, role: 'callee c, called in 7 cases', unread: 'its recorded lines are not placed in the checkout: the file was renamed' },
      { file: 'src/gone.ts', line: 1, end: 2, role: 'caller gone, calling it in 4 cases', unread: 'it is not in the checkout' },
    ]);
  });

  it('give a line in a file the index does not hold, or holds no parse of, no text, and say why', () => {
    const held: readonly LineHeld[] = [{ file: 'src/a.ts', line: 2, read: false, changed: false, holders: [] }];
    const asks = [
      { said: 'src/z.ts:1', file: 'src/z.ts', line: 1 },
      { said: 'src/a.ts:2', file: 'src/a.ts', line: 2 },
    ];

    const targets = budgetAsks(root, asks, held, 'no suite has prepared journeys').map((ask) => ask.target.unread);

    expect(targets).toEqual(['the index does not hold the file', 'the index holds no parse of its declarations, so which one holds the line is not known']);
  });

  it('say why no neighbour or case is packed when the journeys hold no function for the line', () => {
    const { focus: _, ...unfocused } = asked([], []);
    const ask = (journeys: readonly JourneysAround[]): readonly string[] | undefined => budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys)[0]?.notes;

    expect(ask([])).toEqual(['no recorded neighbour or case is packed: nothing is recorded']);
    expect(ask([{ suite: 'unit', answer: { cases: 0, files: [], notPrepared: 'the journeys were not prepared' } }])).toEqual(['no recorded neighbour or case is packed: unit: not prepared: the journeys were not prepared. `variance index` prepares them from the latest recording.']);
    expect(ask([{ answer: { cases: 9, files: [{ ...unfocused, writtenSince: true }] } }])).toEqual(['no recorded neighbour or case is packed: the line was written after the recording, so no recorded case ran it']);
    expect(ask([{ answer: { cases: 9, files: [unfocused] } }])).toEqual(['no recorded neighbour or case is packed: no recorded case entered a function holding the line']);
  });

  it('take the case among those that entered the block holding the line, and say so when none did', () => {
    const holding = { name: 'b/inner', kind: 'function', line: 4, end: 4, cases: 3 };
    const entered = [{ name: 'b/inner', kind: 'function', line: 4, end: 4, cases: 6 }];
    sense.pathsThrough.mockReturnValue({
      cases: 9,
      paths: [
        { cases: 3, files: 1, entered: [], median: 3, passage: false, smallest: { case: 1, id: 'small', file: 'test/b.test.ts', name: 'runs a', blocks: 3 } },
        { cases: 6, files: 1, entered, median: 9, passage: true, smallest: { case: 0, id: 'large', file: 'test/b.test.ts', name: 'runs everything', blocks: 9 } },
      ],
    });
    const ask = (paths: boolean): readonly PackAsk[] => {
      if (!paths) sense.pathsThrough.mockReturnValue({ cases: 0, paths: [] });
      return budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, [{ answer: { cases: 9, commit: 'abcdef0123456', files: [{ ...asked([], []), holding }] } }]);
    };

    expect(ask(true)[0]?.around.at(-1)?.role).toBe('case `runs everything`, which ran the line');
    expect(ask(false)[0]?.notes).toEqual(['no recorded case entered the block holding the line']);
  });

  it('name a case with no body of its own instead of packing it', () => {
    sense.caseBody.mockReturnValue(null);
    const journeys: readonly JourneysAround[] = [{ answer: { cases: 9, commit: 'abcdef0123456', files: [asked([], [])] } }];

    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys);

    expect(ask?.notes).toEqual(['case `runs a` ran the line, and test/b.test.ts declares no `it` of that title, so its body sits in a shared suite or is built from data, and is not packed']);
  });

  it('name why a case body is not packed when the file that declares it does not read', () => {
    sense.caseBody.mockReturnValue({ unread: 'test/b.test.ts is not held: the checkout leaves it out of the working tree, and git\'s objects hold no blob for it' });
    const journeys: readonly JourneysAround[] = [{ answer: { cases: 9, commit: 'abcdef0123456', files: [asked([], [])] } }];

    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys);

    expect(ask?.notes).toEqual(['case `runs a` ran the line, and its body is not packed: test/b.test.ts is not held: the checkout leaves it out of the working tree, and git\'s objects hold no blob for it']);
  });

  it('give no neighbour or case text from a recording that names no commit', () => {
    const journeys: readonly JourneysAround[] = [{ answer: { cases: 9, files: [asked([call('a', 'src/a.ts', 1, 3, 5)], [])] } }];

    const [ask] = budgetAsks(root, [{ said: 'src/b.ts:4', file: 'src/b.ts', line: 4 }], HELD, journeys);

    expect(ask?.around).toEqual([{ file: 'src/a.ts', line: 1, end: 3, role: 'caller a, calling it in 5 cases', unread: "the recording names no commit, so its lines may not be the checkout's" }]);
    expect(ask?.notes).toEqual(["case `runs a` in test/b.test.ts ran the line, and its body is not packed, as the one in the checkout may not be the one that ran: the recording names no commit, so its lines may not be the checkout's"]);
  });
});
