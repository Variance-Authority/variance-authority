import { describe, expect, it } from 'vitest';
import type { ModuleId } from '../instrument/index.js';
import {
  AMBIENT,
  type CaseJournal,
  countCrossings,
  executionIndexFrom,
  ownedExecutionIndexFrom,
  packCase,
  packFrames,
  settledAcross,
  unpackCase,
  unpackFrames,
} from './cases.js';
import { layerCaseIndex } from './case-layer.js';
import { decodeSetExecutionIndex, encodeAsSetExecutionIndex, openSetExecutionIndex } from './execution-set-format.js';
import { NO_OWNER } from './format-layout.js';
import type { CapturedModule } from './instrumented-modules.js';
import { coveringTests } from './reverse.js';

function captured(file: string, id: ModuleId, lines: readonly [number, number][]): CapturedModule {
  return {
    file,
    id,
    sourceDigest: 'digest',
    instrumented: true,
    blocks: lines.map(([startLine, endLine], ordinal) => ({
      ordinal,
      kind: ordinal === 0 ? 'module' : 'branch',
      digest: `block-${ordinal}`,
      name: ordinal === 0 ? '' : 'decide',
      path: 'decide',
      startLine,
      endLine,
      source: true,
      testFiles: [],
    })),
  };
}

const inventory = new Map<ModuleId, CapturedModule>([
  [7, captured('src/decide.ts', 7, [[1, 9], [2, 4], [5, 7]])],
]);

function journal(file: string, name: string, id: string, hits: number[], shared: number[] = []): CaseJournal {
  return { file, name, id, modules: [{ id: 7, hits, shared }] };
}

describe('a case coordinate', () => {
  it('survives the one string a journal frame names itself with', () => {
    const packed = packCase('test/branch.case.ts', 'decide > takes alpha', '3_1');
    expect(unpackCase(packed)).toEqual({
      file: 'test/branch.case.ts',
      name: 'decide > takes alpha',
      id: '3_1',
    });
  });

  it('carries the limit its case ran under, beside the project, and packs as before without one', () => {
    const limited = packCase('a.test.ts', 'adds', '1', 'unit', 5000);

    expect(unpackCase(limited)).toEqual({ file: 'a.test.ts', name: 'adds', id: '1', project: 'unit', limit: 5000 });
    expect(unpackCase(packCase('a.test.ts', 'adds', '1', undefined, 5000)).limit).toBe(5000);
    expect(packCase('a.test.ts', 'adds', '1', undefined, undefined)).toBe(['a.test.ts', 'adds', '1'].join('\0'));
  });

  it('reads a bare file path as the bucket no case owns', () => {
    expect(unpackCase('test/branch.case.ts')).toEqual({
      file: 'test/branch.case.ts',
      name: AMBIENT,
      id: AMBIENT,
    });
  });
});

describe('case frames in one file', () => {
  it('come back as the frames that went in', () => {
    const frames = [Uint8Array.of(1, 2, 3), Uint8Array.of(), Uint8Array.of(9)];

    expect(unpackFrames(packFrames(frames)).map((frame) => [...frame])).toEqual([[1, 2, 3], [], [9]]);
  });

  it('refuse a tail that never arrived rather than guess where it ended', () => {
    const packed = packFrames([Uint8Array.of(1, 2, 3, 4, 5)]);

    expect(() => unpackFrames(packed.subarray(0, 6))).toThrow('case journal');
  });
});

describe('folding case frames into an execution index', () => {
  it('separates two cases in one file that entered different branches', () => {
    const index = executionIndexFrom([
      journal('test/branch.case.ts', 'takes alpha', '1_0', [0, 1]),
      journal('test/branch.case.ts', 'takes gamma', '1_1', [0, 2]),
    ], inventory);

    expect(coveringTests(index, { file: 'src/decide.ts', line: 3 }).map((test) => test.name))
      .toEqual(['takes alpha']);
    expect(coveringTests(index, { file: 'src/decide.ts', line: 6 }).map((test) => test.name))
      .toEqual(['takes gamma']);
  });

  it('gives what no case owns to every case in that file, and to no other file', () => {
    const index = executionIndexFrom([
      journal('test/branch.case.ts', 'takes alpha', '1_0', [1]),
      journal('test/branch.case.ts', 'takes gamma', '1_1', [2]),
      journal('test/other.case.ts', 'elsewhere', '2_0', [1]),
      // Module evaluation and `beforeEach` run outside every case scope.
      journal('test/branch.case.ts', AMBIENT, AMBIENT, [0]),
    ], inventory);

    expect(coveringTests(index, { file: 'src/decide.ts', line: 1 }).map((test) => test.id)).toEqual([
      'test/branch.case.ts > takes alpha',
      'test/branch.case.ts > takes gamma',
    ]);
  });

  it('flags a region a load reached and credits only the cases that called into it', () => {
    const index = executionIndexFrom([
      journal('test/branch.case.ts', 'never calls in', '1_0', []),
      journal('test/branch.case.ts', 'calls in', '1_1', [1]),
      journal('test/branch.case.ts', AMBIENT, AMBIENT, [1], [1]),
    ], inventory);

    const block = index.modules[0]?.blocks[1];
    expect(block?.loaded).toBe(true);
    expect(block?.crossings.map((crossing) => index.tests[crossing.test]?.name)).toEqual(['calls in']);
  });

  it('keeps a region only a load reached, with no case credited', () => {
    const index = executionIndexFrom([
      journal('test/branch.case.ts', 'never calls in', '1_0', []),
      journal('test/branch.case.ts', AMBIENT, AMBIENT, [1], [1]),
    ], inventory);

    const block = index.modules[0]?.blocks[1];
    expect(block).toMatchObject({ loaded: true, crossings: [] });
  });

  it('distinguishes two cases a file gave the same name', () => {
    const index = executionIndexFrom([
      journal('test/branch.case.ts', 'same', 'a', [1]),
      journal('test/branch.case.ts', 'same', 'b', [2]),
    ], inventory);

    expect(index.tests.map((test) => test.id)).toEqual([
      'test/branch.case.ts > same',
      'test/branch.case.ts > same#1',
    ]);
  });

  it('refuses a repeated name numbered onto a case literally named so', () => {
    expect(() => executionIndexFrom([
      journal('test/branch.case.ts', 'same', 'a', [1]),
      journal('test/branch.case.ts', 'same', 'b', [2]),
      journal('test/branch.case.ts', 'same#1', 'c', [1]),
    ], inventory)).toThrow('cannot number the cases of test/branch.case.ts: "same#1" is the name of one case and the number of a repeated "same". Rename one of them.');
  });

  it('joins the frame a case wrote on settling to the one its outliving work wrote later', () => {
    const index = executionIndexFrom([
      journal('test/branch.case.ts', 'takes alpha', '1_0', [1]),
      journal('test/branch.case.ts', 'takes alpha', '1_0', [2]),
    ], inventory);

    expect(index.tests.map((test) => test.id)).toEqual(['test/branch.case.ts > takes alpha']);
    expect(coveringTests(index, { file: 'src/decide.ts', line: 6 }).map((test) => test.name))
      .toEqual(['takes alpha']);
  });

  it('keeps the later frame\'s list of pages or endpoints where it kept one, and the earlier one\'s where it did not', () => {
    const settled = { ...journal('test/branch.case.ts', 'takes alpha', '1_0', [1]), endpoints: [{ endpoint: 'GET /early' }], visits: [{ path: '/early', modules: [] }] };
    const later = { ...journal('test/branch.case.ts', 'takes alpha', '1_0', [2]), endpoints: [{ endpoint: 'GET /late' }] };
    const { index, visits } = ownedExecutionIndexFrom([settled, later], inventory);

    expect(index.tests.map(({ endpoints }) => endpoints)).toEqual([[{ endpoint: 'GET /late' }]]);
    expect(visits?.map((each) => each?.paths)).toEqual([['/early']]);
  });

  it('carries whether each journey ended, and a finished attempt closes a stopped one', () => {
    const settled = (name: string, stopped: boolean | undefined, hits: number[]): CaseJournal => ({
      ...journal('test/branch.case.ts', name, name, hits),
      ...(stopped === undefined ? {} : { stopped }),
    });
    const index = executionIndexFrom([
      settled('threw', true, [1]),
      settled('retried', true, [1]),
      settled('retried', false, [1, 2]),
      settled('unsaid', undefined, [2]),
    ], inventory);

    expect(index.tests.map((test) => [test.name, test.stopped])).toEqual([
      ['retried', false],
      ['threw', true],
      ['unsaid', undefined],
    ]);
  });

  it('reads the same however the frames landed on disk', () => {
    const frames = [
      journal('b/two.case.ts', 'beta', '2', [2]),
      journal('a/one.case.ts', 'alpha', '1', [1]),
    ];

    expect(executionIndexFrom(frames, inventory))
      .toEqual(executionIndexFrom([...frames].reverse(), inventory));
  });

  it('counts one crossing per case and region, which is the number that grows', () => {
    const index = executionIndexFrom([
      journal('test/branch.case.ts', 'takes alpha', '1_0', [0, 1]),
      journal('test/branch.case.ts', 'takes gamma', '1_1', [0, 2]),
    ], inventory);

    expect(countCrossings(index)).toBe(4);
  });

  it('leaves out a module no case entered', () => {
    expect(executionIndexFrom([], inventory).modules).toEqual([]);
  });

  it('names each region\'s owner, so a driver\'s run laid over a cut without its branch hands the branch the function\'s cases', () => {
    const cut = (regions: readonly (readonly [kind: string, name: string, lines: [number, number], owner?: number])[]): ReadonlyMap<ModuleId, CapturedModule> =>
      new Map([[7, {
        file: 'src/decide.ts', id: 7, sourceDigest: 'digest', instrumented: true,
        blocks: regions.map(([kind, name, [startLine, endLine], owner], ordinal) => ({
          ordinal, kind, digest: `block-${ordinal}`, name, path: name, startLine, endLine, source: true, testFiles: [],
          ...(owner === undefined ? {} : { owner }),
        })),
      }]]);
    const held = cut([['module', '', [1, 9]], ['function', 'decide', [2, 8], 0]]);
    const recorded = cut([['module', '', [1, 9]], ['function', 'decide', [2, 8], 0], ['branch', 'decide/then', [3, 4], 1]]);
    const owned = (journals: CaseJournal[], cuts: ReadonlyMap<ModuleId, CapturedModule>): Uint8Array => {
      const { index, owners } = ownedExecutionIndexFrom(journals, cuts);
      return encodeAsSetExecutionIndex(index, owners);
    };
    const record = owned([journal('a.test.ts', 'alpha', '1', [1])], held);
    // The bytes a browser driver hands the record (`journal.ts`).
    const run = owned([journal('b.test.ts', 'beta', '2', [0])], recorded);

    const { merged } = layerCaseIndex(record, run, { ran: ['b.test.ts'], finished: ['b.test.ts'], before: false });

    const laid = decodeSetExecutionIndex(merged);
    expect(Object.fromEntries(laid.modules[0]!.blocks.map((block) => [block.name, block.crossings.map(({ test }) => laid.tests[test]!.name)])))
      .toEqual({ '': ['beta'], decide: ['alpha'], 'decide/then': ['alpha'] });
  });
  it('names the owners of each cut of a file apart, where a source and its build both reached the run', () => {
    const cut = (id: ModuleId, owners: readonly (number | undefined)[]): CapturedModule => ({
      ...captured('src/decide.ts', id, owners.map((_, at) => [1 + at, 9 - at])),
      blocks: captured('src/decide.ts', id, owners.map((_, at) => [1 + at, 9 - at])).blocks
        .map((block, at) => ({ ...block, ...(owners[at] === undefined ? {} : { owner: owners[at] }) })),
    });
    const byId = new Map<ModuleId, CapturedModule>([[7, cut(7, [undefined, 0, 1])], [8, cut(8, [undefined, 0])]]);
    const run: CaseJournal = { file: 'a.test.ts', name: 'alpha', id: '1', modules: [{ id: 7, hits: [2], shared: [] }, { id: 8, hits: [1], shared: [] }] };

    const { index, owners } = ownedExecutionIndexFrom([run], byId);
    const opened = openSetExecutionIndex(encodeAsSetExecutionIndex(index, owners));

    expect(opened?.modules.map((module) => [...(module.owner ?? [])])).toEqual([[NO_OWNER, 0, 1], [NO_OWNER, 0]]);
  });

  it('lays each case\'s page paths beside it, in the order of its tests, and none beside a case that kept none', () => {
    const visiting: CaseJournal = { ...journal('b.test.ts', 'beta', '2', [1]), visits: [{ path: '/b', modules: [{ id: 7, hits: [1] }] }] };

    const { index, visits } = ownedExecutionIndexFrom([visiting, journal('a.test.ts', 'alpha', '1', [2])], inventory);

    expect(index.tests.map(({ file }, test) => [file, visits?.[test]?.paths])).toEqual([['a.test.ts', undefined], ['b.test.ts', ['/b']]]);
  });
});

describe('settling two attempts of one case', () => {
  it('is finished when either finished, stopped when one stopped and none finished, and unsaid otherwise', () => {
    expect(settledAcross(true, false)).toEqual({ stopped: false });
    expect(settledAcross(false, true)).toEqual({ stopped: false });
    expect(settledAcross(true, undefined)).toEqual({ stopped: true });
    expect(settledAcross(undefined, undefined)).toEqual({});
  });
});
