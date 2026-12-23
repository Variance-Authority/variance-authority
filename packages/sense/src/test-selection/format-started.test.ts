import { describe, expect, it } from 'vitest';
import type { TestCoverage } from './coverage.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import { layCoverage } from './format-layer.js';
import { DURATION, FORMAT, LANE, PHASES, START, STARTED, STARTED_SECTIONS, UNTIMED_FORMAT, UNWATCHED_FORMAT, sections, type Header, type Stored } from './format-layout.js';
import { openTestCoverage } from './format-view.js';
import type { StartedPrograms } from './started-programs.js';

const CLI: StartedPrograms = [{ caller: 'test/run.ts', program: 'dist/cli.js' }];
const INLINE: StartedPrograms = [{ caller: 'test/b.test.ts', program: null }, { caller: 'test/run.ts', program: 'node_modules/tool/cli.js' }];

/** One test file a row, `complete` as given, and what its run started. */
function coverage(...rows: readonly (readonly [file: string, started: StartedPrograms | undefined, complete?: boolean])[]): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: rows.map(([file, startedPrograms, complete = true]) => ({
      file,
      complete,
      preconditions: [{ name: file, digest: `source:${file}` }],
      ...(startedPrograms === undefined ? {} : { startedPrograms }),
    })),
    modules: [],
  };
}

const started = (bytes: Uint8Array): unknown[] => decodeTestCoverage(bytes).tests.map((test) => test.startedPrograms);

function headerOf(bytes: Buffer): { header: Header; base: number } {
  const length = bytes.readUInt32LE(0);
  return { header: JSON.parse(bytes.toString('utf8', 4, 4 + length).replace(/\0+$/, '')) as Header, base: 4 + length };
}

/** The same snapshot in the layout `version`: its sections as stored, less `without`. */
function relaid(bytes: Buffer, version: number, without: readonly string[]): Buffer {
  const { header, base } = headerOf(bytes);
  const kept: Record<string, Stored> = {};
  for (const section of header.sections) {
    if (without.includes(section.name)) continue;
    const plain = bytes.subarray(base + section.offset, base + section.offset + section.length);
    kept[section.name] = { plain, rows: section.length / section.width, width: section.width };
  }
  return sections(kept, version);
}

/** The same snapshot in the layout before anybody watched. */
const unwatched = (bytes: Buffer): Buffer => relaid(bytes, UNWATCHED_FORMAT, STARTED_SECTIONS);

describe('which programs a test file started', () => {
  it('reads back every state: nobody watched, watched and none, some, and a process no watch can sit in', () => {
    const whole = coverage(['test/a.test.ts', undefined], ['test/b.test.ts', INLINE], ['test/c.test.ts', []], ['test/d.test.ts', 'unwatchable']);

    expect(decodeTestCoverage(encodeTestCoverage(whole))).toEqual(whole);
  });

  it('writes one start once, however often the test made it', () => {
    expect(started(encodeTestCoverage(coverage(['test/a.test.ts', [...CLI, ...CLI]])))).toEqual([CLI]);
  });

  it('opens a snapshot written before anybody watched as one nobody watched, not as none started', () => {
    const before = unwatched(encodeTestCoverage(coverage(['test/a.test.ts', CLI])));

    expect(openTestCoverage(before).testStarted).toBeUndefined();
    expect(started(before)).toEqual([undefined]);
  });

  it('reads the layout the JVM agent writes as tests whose starts nobody can watch, and the same layout from a JavaScript run as unwatched', () => {
    const bytes = encodeTestCoverage(coverage(['test/a.test.ts', 'unwatchable']));
    const untimed = (without: readonly string[]): Buffer => relaid(bytes, UNTIMED_FORMAT, [DURATION, PHASES, START, LANE, ...without]);

    expect(started(untimed([]))).toEqual(['unwatchable']);
    expect(started(untimed(STARTED_SECTIONS))).toEqual([undefined]);
  });

  it('reads the list of a watched test wherever a record holds one, whatever its layout', () => {
    const bytes = encodeTestCoverage(coverage(['test/a.test.ts', CLI]));

    expect(started(relaid(bytes, UNTIMED_FORMAT, [DURATION, PHASES, START, LANE]))).toEqual(started(bytes));
  });

  it('refuses starts whose bounds run backwards, rather than read a test as one that started none', () => {
    const bytes = encodeTestCoverage(coverage(['test/a.test.ts', CLI], ['test/b.test.ts', CLI]));
    const { header, base } = headerOf(bytes);
    const offsets = header.sections.find((section) => section.name === STARTED.offsets)!;
    bytes.writeUInt32LE(2, base + offsets.offset + 4);
    bytes.writeUInt32LE(1, base + offsets.offset + 8);

    expect(() => started(bytes)).toThrow(/not a variance-authority test coverage artifact/u);
  });

  it('replaces what was held after a whole run, and adds to it after a run of some cases', () => {
    const held = encodeTestCoverage(coverage(['test/b.test.ts', CLI]));

    expect(started(layCoverage(held, coverage(['test/b.test.ts', []])))).toEqual([[]]);
    expect(started(layCoverage(held, coverage(['test/b.test.ts', INLINE, false])))).toEqual([[INLINE[0], ...CLI, INLINE[1]]]);
  });

  it('keeps an unwatched test unwatched until a whole run is watched', () => {
    const before = unwatched(encodeTestCoverage(coverage(['test/a.test.ts', undefined])));

    expect(started(layCoverage(before, coverage(['test/a.test.ts', CLI, false])))).toEqual([undefined]);
    const whole = layCoverage(before, coverage(['test/a.test.ts', CLI]));
    expect(started(whole)).toEqual([CLI]);
    expect(headerOf(whole).header.version).toBe(FORMAT);
  });
});
