import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withCaseSections } from './case-record.js';
import { isTestCoverageFile } from './coverage-file.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import { layCoverage } from './format-layer.js';
import { landedCoverage } from './fold-landing.js';
import {
  DURATION,
  FORMAT,
  NO_DURATION,
  PHASES,
  LANE,
  START,
  UNCASED_FORMAT,
  UNPHASED_FORMAT,
  UNTIMED_FORMAT,
  durationWord,
  readableFormat,
  sections,
  type Header,
  type Stored,
} from './format-layout.js';
import { openTestCoverage } from './format-view.js';
import type { CoverageTest, TestCoverage } from './coverage.js';

const TESTS = ['test/alpha.test.ts', 'test/beta.test.ts', 'test/gamma.test.ts'];

/** Three tests over one module; `durations[n]` is what the runner reported for test `n`. */
function coverage(durations: readonly (number | undefined)[]): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: TESTS.map((file, at) => ({
      file,
      complete: true,
      preconditions: [{ name: file, digest: `source:${file}` }],
      ...(durations[at] === undefined ? {} : { duration: durations[at] }),
    })),
    modules: [{
      file: 'src/decide.ts',
      sourceDigest: 'source:src/decide.ts',
      instrumented: true,
      blocks: [{
        ordinal: 0,
        kind: 'module',
        digest: 'block:src/decide.ts',
        name: '',
        path: 'module',
        startLine: 1,
        endLine: 3,
        source: true,
        testFiles: [...TESTS],
      }],
    }],
  };
}

function headerOf(bytes: Buffer): { header: Header; base: number } {
  const length = bytes.readUInt32LE(0);
  const header = JSON.parse(bytes.toString('utf8', 4, 4 + length).replace(/\0+$/, '')) as Header;
  return { header, base: 4 + length };
}

/** The same snapshot in another layout: its sections copied as stored, less the ones `without` names. */
function relaid(bytes: Buffer, version: number, without: readonly string[]): Buffer {
  const { header, base } = headerOf(bytes);
  const kept: Record<string, Stored> = {};
  for (const section of header.sections) {
    if (without.includes(section.name)) continue;
    // Every section of a snapshot this small is stored as it is, never as runs.
    expect(section.rows).toBeUndefined();
    const plain = bytes.subarray(base + section.offset, base + section.offset + section.length);
    kept[section.name] = { plain, rows: section.length / section.width, width: section.width };
  }
  return sections(kept, version);
}

describe('what the runner said a test file cost', () => {
  it('is stored to the whole millisecond, and a test the runner did not time reads back untimed', () => {
    const written = encodeTestCoverage(coverage([12.4, undefined, 0]));

    expect(headerOf(written).header.version).toBe(FORMAT);
    expect(decodeTestCoverage(written).tests.map((test) => test.duration)).toEqual([12, undefined, 0]);
    expect(openTestCoverage(written).testDuration?.all()).toEqual(Uint32Array.of(12, NO_DURATION, 0));
  });

  it('stores what no runner could have meant as untimed, never as zero', () => {
    expect([undefined, -1, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 40].map(durationWord))
      .toEqual([NO_DURATION, NO_DURATION, NO_DURATION, NO_DURATION, NO_DURATION]);
    expect(durationWord(0.4)).toBe(0);
  });

  it('opens a snapshot written before durations were recorded, as one whose runner timed nothing', async () => {
    const untimed = relaid(encodeTestCoverage(coverage([5, 6, 7])), UNTIMED_FORMAT, [DURATION, PHASES, START, LANE]);

    expect(openTestCoverage(untimed).testDuration).toBeUndefined();
    const decoded = decodeTestCoverage(untimed);
    expect(decoded.tests.map((test) => test.duration)).toEqual([undefined, undefined, undefined]);
    expect(decoded).toEqual(coverage([]));

    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-untimed-'));
    try {
      const file = resolve(directory, 'coverage.bin');
      await writeFile(file, untimed);
      expect(isTestCoverageFile(file)).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('layers a run over that older snapshot into the current layout, timing only what the run timed', () => {
    const untimed = relaid(encodeTestCoverage(coverage([])), UNTIMED_FORMAT, [DURATION, PHASES, START, LANE]);
    const whole = coverage([]);
    const run: TestCoverage = {
      ...whole,
      tests: [{ ...whole.tests[1]!, duration: 21.7 }],
      modules: whole.modules.map((module) => ({
        ...module,
        blocks: module.blocks.map((block) => ({ ...block, testFiles: [TESTS[1]!] })),
      })),
    };

    const layered = layCoverage(untimed, run);

    expect(headerOf(layered).header.version).toBe(FORMAT);
    expect(decodeTestCoverage(layered).tests.map((test) => [test.file, test.duration])).toEqual([
      ['test/alpha.test.ts', undefined],
      ['test/beta.test.ts', 22],
      ['test/gamma.test.ts', undefined],
    ]);
  });

  it('layers a run over a snapshot written before the record held cases, carrying its tests', () => {
    const uncased = relaid(encodeTestCoverage(coverage([5, 6, 7])), UNCASED_FORMAT, [PHASES, START, LANE]);
    const whole = coverage([]);
    const run: TestCoverage = { ...whole, tests: [whole.tests[1]!], modules: [] };

    expect(decodeTestCoverage(layCoverage(uncased, run)).tests.map((test) => [test.file, test.duration])).toEqual([
      ['test/alpha.test.ts', 5],
      ['test/beta.test.ts', undefined],
      ['test/gamma.test.ts', 7],
    ]);
  });

  it('lays over exactly the layouts the reader opens: the addon and this package agree', () => {
    const laysOver = (version: number): boolean => {
      const held = relaid(encodeTestCoverage(coverage([1, 2, 3])), version, version === FORMAT ? [] : version === UNTIMED_FORMAT ? [DURATION, PHASES, START, LANE] : [PHASES, START, LANE]);
      try {
        layCoverage(held, coverage([]));
        return true;
      } catch {
        return false;
      }
    };
    const versions = [UNTIMED_FORMAT - 1, UNTIMED_FORMAT, UNCASED_FORMAT, UNPHASED_FORMAT, FORMAT, FORMAT + 1];

    expect(versions.map(laysOver)).toEqual(versions.map(readableFormat));
    expect(versions.map(laysOver)).toEqual([false, true, true, true, true, false]);
  });

  it('refuses a current-layout snapshot that lacks the duration section', () => {
    const lacking = relaid(encodeTestCoverage(coverage([1, 2, 3])), FORMAT, [DURATION]);

    expect(() => openTestCoverage(lacking)).toThrow(/not a variance-authority test coverage artifact/);
  });

  it('refuses a duration section that does not hold one row a test', () => {
    const written = encodeTestCoverage(coverage([1, 2, 3]));
    const { header, base } = headerOf(written);
    const kept: Record<string, Stored> = {};
    for (const section of header.sections) {
      const plain = written.subarray(base + section.offset, base + section.offset + section.length);
      kept[section.name] = section.name === DURATION
        ? { plain: Buffer.from(Uint32Array.of(1, 2).buffer), rows: 2, width: 4 }
        : { plain, rows: section.length / section.width, width: section.width };
    }

    expect(() => openTestCoverage(sections(kept))).toThrow(/not a variance-authority test coverage artifact/);
  });
});

describe('the time a partial run leaves', () => {
  type Reading = Pick<CoverageTest, 'duration' | 'phases' | 'start' | 'lane'>;
  /** Each case's milliseconds; a case the runner saw fail is wrapped. */
  type Cases = Readonly<Record<string, number | { readonly stopped: number } | undefined>>;
  const ALPHA = TESTS[0]!;
  const WHOLE: Reading = { duration: 60_000, phases: { setup: 500, cases: 59_000 }, start: 1_700_000_000_000, lane: 2 };
  const CASES: Cases = { slow: 58_000, quick: 900 };

  const indexed = (cases: Cases) => encodeAsSetExecutionIndex({
    tests: Object.entries(cases).map(([name, time]) => ({
      id: `${ALPHA}#${name}`, file: ALPHA, name,
      ...(time === undefined ? {} : typeof time === 'number' ? { stopped: false, duration: time } : { stopped: true, duration: time.stopped }),
    })),
    modules: [],
  });
  /** A run of alpha alone, of every case or of a part of them. */
  const ran = (complete: boolean, reading: Reading, digest = 'same'): TestCoverage => ({
    ...coverage([]),
    tests: [{ file: ALPHA, complete, preconditions: [{ name: ALPHA, digest }], ...reading }],
    modules: [],
  });
  /** Alpha once a run of a part of it is laid over `whole`; either side keeps the cases it is given. */
  const after = (whole: TestCoverage, held: Cases | undefined, part: TestCoverage, cases?: Cases): Reading => {
    const record = withCaseSections(encodeTestCoverage(whole), held === undefined ? {} : { index: indexed(held) });
    const laid = layCoverage(record, part, undefined, undefined, undefined, { cases: cases === undefined ? undefined : indexed(cases) });
    const { duration, phases, start, lane } = decodeTestCoverage(laid).tests[0]!;
    return { duration, phases, start, lane };
  };
  const all = (reading: Reading): Reading => ({ duration: undefined, phases: undefined, start: undefined, lane: undefined, ...reading });
  const part: Reading = { duration: 40, phases: { setup: 700, cases: 40 }, start: 1_700_000_100_000, lane: 0 };

  it('replaces the time of the cases that ran and of the phases before them, and carries the rest', () => {
    expect(after(ran(true, WHOLE), CASES, ran(false, part), { quick: 30 }))
      .toEqual(all({ ...WHOLE, duration: 59_130, phases: { setup: 700, cases: 58_130 } }));
  });

  it('is laid the same way when shards land, by the cases their own record keeps', () => {
    const held = withCaseSections(encodeTestCoverage(ran(true, WHOLE)), { index: indexed(CASES) });
    const shard = withCaseSections(encodeTestCoverage(ran(false, part)), { index: indexed({ quick: 30 }) });

    expect(decodeTestCoverage(Buffer.from(landedCoverage(held, shard))).tests[0]!.duration).toBe(59_130);
  });

  it('follows a slow case that became quick', () => {
    expect(after(ran(true, WHOLE), CASES, ran(false, part), { slow: 10 }).duration).toBe(2_010);
  });

  it('adds a case the record did not hold, and one that became slower', () => {
    expect(after(ran(true, WHOLE), CASES, ran(false, part), { fresh: 250 }).duration).toBe(60_250);
    expect(after(ran(true, WHOLE), CASES, ran(false, part), { quick: 1_400 }).duration).toBe(60_500);
  });

  it('comes back when a case that was slow, failed or hung for a while runs as before, however often', () => {
    let time = WHOLE.duration;
    // `slow` failed at once in an earlier part, so the index holds far less than the file's time does.
    let held: Cases = { slow: { stopped: 10 }, quick: 900 };
    for (const quick of [30_000, 900, { stopped: 5_000 }, 900, 1_400, 900, 30_000, 900]) {
      time = after(ran(false, { duration: time }), held, ran(false, part), { quick }).duration;
      held = { ...held, quick };
    }
    expect(time).toBe(60_000);
  });

  it('is raised by the import a part paid, where no cases say what else it ran', () => {
    expect(after(ran(true, { phases: { collect: 100, cases: 900 } }), undefined, ran(false, { phases: { collect: 9_000, cases: 40 } })).phases)
      .toEqual({ collect: 9_000, cases: 900 });
  });

  it('is raised by what the part itself took, since the whole costs at least that, whatever cases either side kept', () => {
    const longer: Reading = { duration: 90_000, phases: { cases: 89_000 } };
    const raised = all({ ...WHOLE, duration: 90_000, phases: { setup: 500, cases: 89_000 } });

    expect(after(ran(true, WHOLE), CASES, ran(false, longer), { slow: 89_000 })).toEqual(raised);
    expect(after(ran(true, WHOLE), undefined, ran(false, longer, 'edited'))).toEqual(raised);
    expect(after(ran(false, { duration: 40 }), undefined, ran(false, { duration: 60_000 })).duration).toBe(60_000);
    expect(after(ran(false, { duration: 1_000 }), { slow: undefined }, ran(false, { duration: 58_000 }), { slow: 58_000 }).duration).toBe(58_000);
  });

  it('is not raised by the sum of cases alone, which may have run side by side or under an earlier name', () => {
    expect(after(ran(true, WHOLE), { slow: 10, beside: 58_000 }, ran(false, { duration: 58_100 }), { slow: 58_000 }).duration).toBe(60_000);
    expect(after(ran(true, WHOLE), CASES, ran(false, { duration: 58_100 }), { renamed: 58_000 }).duration).toBe(60_000);
  });

  it('is not lowered by a case that stopped early, or that only one side timed', () => {
    expect(after(ran(true, WHOLE), CASES, ran(false, part), { slow: { stopped: 10 }, quick: 30 }).duration).toBe(59_130);
    expect(after(ran(true, WHOLE), CASES, ran(false, part), { slow: undefined, quick: 30 }).duration).toBe(59_130);
    expect(after(ran(true, WHOLE), { slow: undefined, quick: 900 }, ran(false, part), { slow: 10 }).duration).toBe(60_000);
  });

  it('is carried whole where the held cases add up to more than the file, as ones that ran side by side do', () => {
    expect(after(ran(true, WHOLE), { slow: 58_000, beside: 58_000 }, ran(false, part), { slow: 10 }).duration).toBe(60_000);
  });

  it('is moved by no case where the record, the run or the file kept none', () => {
    // The part was seen to set up for longer, and the whole takes at least that.
    const carried = all({ ...WHOLE, phases: { setup: 700, cases: 59_000 } });
    expect(after(ran(true, WHOLE), undefined, ran(false, part), { quick: 30 })).toEqual(carried);
    expect(after(ran(true, WHOLE), CASES, ran(false, part))).toEqual(carried);
    expect(after(ran(true, WHOLE), CASES, ran(false, part), {})).toEqual(carried);
  });

  it('is replaced by a whole run, shorter or not timed', () => {
    expect(after(ran(true, WHOLE), CASES, ran(true, { duration: 10 }), { quick: 10 })).toEqual(all({ duration: 10 }));
    expect(after(ran(true, WHOLE), CASES, ran(true, {}))).toEqual(all({}));
  });

  it('is the part\'s own where no run left a time', () => {
    expect(after(ran(true, {}), CASES, ran(false, { duration: 40 }), { quick: 30 })).toEqual(all({ duration: 40 }));
  });
});
