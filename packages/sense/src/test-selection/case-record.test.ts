import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { encodeRecordedAttempts } from './attempts-record.js';
import { caseSectionsOf, keepsCases, keepsEyes, recordOfCases, recordedAttemptsAt, recordedCases, recordedEyesOf, sharedRecord, withCaseSections, withoutCoverage } from './case-record.js';
import { decodeExecutionIndex, encodeExecutionIndex } from './execution-format.js';
import { decodeRecordedEyes, encodeRecordedEyes } from './eyes-record.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import { sections } from './format-layout.js';
import { openTestCoverage } from './format-view.js';
import { selectTestFilesFromView } from './select.js';
import type { ExecutionIndex } from './execution-format.js';
import type { TestCoverage } from './index.js';

const COVERAGE: TestCoverage = {
  version: 3,
  instrumentation: 'fixture',
  commit: 'a'.repeat(40),
  tests: [{ file: 'test/total.test.ts', complete: true, preconditions: [] }],
  modules: [],
};

const INDEX: ExecutionIndex = {
  tests: [{ id: 'test/total.test.ts > discounts', file: 'test/total.test.ts', name: 'discounts', stopped: false }],
  modules: [{
    file: 'src/total.ts',
    blocks: [{
      kind: 'function', name: 'applyDiscount', path: 'applyDiscount', startLine: 1, endLine: 3, source: true,
      crossings: [{ test: 0, distance: 0 }],
    }],
  }],
};

const LAST = Buffer.from('{"files":["test/total.test.ts"]}\n');

let dir: string | undefined;
let written = 0;

afterEach(() => {
  if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

/** `bytes` in a file of its own, in the one folder each test removes after it. */
function at(bytes: Uint8Array): string {
  dir ??= mkdtempSync(join(tmpdir(), 'case-record-'));
  const file = join(dir, `coverage-${written++}.bin`);
  writeFileSync(file, bytes);
  return file;
}

describe('a record that carries its cases', () => {
  const index = encodeExecutionIndex(INDEX);
  const eyes = Buffer.from(encodeRecordedEyes({ watched: [], journals: [] }));
  const record = withCaseSections(encodeTestCoverage(COVERAGE), { index, before: index, last: LAST, eyes });

  it('reads as the coverage it carried and as the case index it carried', () => {
    expect(decodeTestCoverage(record)).toEqual(decodeTestCoverage(encodeTestCoverage(COVERAGE)));
    expect(decodeExecutionIndex(record)).toEqual(decodeExecutionIndex(index));
    expect(Buffer.from(recordedCases(record))).toEqual(index);
  });

  it('reads its Eyes off the bytes it is held in, so the index and the journals are one run\'s', () => {
    expect(recordedEyesOf(record)).toEqual({ watched: [], journals: [] });
  });

  it('says it keeps cases from its header', () => {
    expect(keepsCases(at(record))).toBe(true);
  });

  it('crosses to another checkout with its index and without the run that is not the taker\'s', () => {
    const shared = sharedRecord(record);
    const parts = caseSectionsOf(shared);
    expect(parts.before).toBeUndefined();
    expect(parts.last).toBeUndefined();
    expect(Buffer.from(parts.index ?? [])).toEqual(index);
    expect(decodeTestCoverage(shared)).toEqual(decodeTestCoverage(record));
  });

  it('keeps its Eyes journals when it crosses, because a crossing is the same person\'s or one they made', () => {
    expect(Buffer.from(caseSectionsOf(record).eyes ?? [])).toEqual(eyes);
    expect(Buffer.from(caseSectionsOf(sharedRecord(record)).eyes ?? [])).toEqual(eyes);
  });

  describe('with how its retried cases\' attempts ended', () => {
    const rows = [
      { case: 'test/total.test.ts > discounts', attempt: 1, ended: 'failed', duration: 4, message: 'expected 1 to be 2', frame: 'test/total.test.ts:7' },
      { case: 'test/total.test.ts > discounts', attempt: 2, ended: 'passed', duration: 3 },
    ];
    const ids = decodeExecutionIndex(caseSectionsOf(record).index!).tests.map((test) => test.id);
    const attempts = Buffer.from(encodeRecordedAttempts(rows, ids));
    const retried = withCaseSections(record, { ...caseSectionsOf(record), attempts });

    it('reads them back in order', () => {
      expect(recordedAttemptsAt(at(retried), ids)).toEqual(rows);
    });

    it('reads a record no such run wrote as attempts not kept, never as no case retried', () => {
      expect(recordedAttemptsAt(at(record), ids)).toBeUndefined();
    });

    it('reads a section beside no case index as attempts not kept, since nothing names its rows', () => {
      const { index: _, ...unindexed } = caseSectionsOf(retried);
      expect(recordedAttemptsAt(at(withCaseSections(record, unindexed)), ids)).toBeUndefined();
    });

    it('keeps them when it crosses, with the index they name their cases in', () => {
      expect(Buffer.from(caseSectionsOf(sharedRecord(retried)).attempts ?? [])).toEqual(attempts);
    });

    it('selects what the same record without them selects', () => {
      const edit = (path: string): string => [
        `diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -2,1 +2,1 @@', '-  was();', '+  is();', '',
      ].join('\n');
      for (const diff of ['', edit('src/total.ts'), edit('test/total.test.ts')]) {
        expect(selectTestFilesFromView(openTestCoverage(retried), diff)).toEqual(selectTestFilesFromView(openTestCoverage(record), diff));
      }
      expect(selectTestFilesFromView(openTestCoverage(retried), edit('test/total.test.ts'))).toEqual(['test/total.test.ts']);
      expect(decodeTestCoverage(retried)).toEqual(decodeTestCoverage(record));
      expect(decodeExecutionIndex(retried)).toEqual(decodeExecutionIndex(record));
    });
  });

  it('is refused by a fold when it holds a section this build does not know, rather than losing it', () => {
    const header = record.readUInt32LE(0);
    const text = record.subarray(4, 4 + header).toString('utf8');
    const renamed = Buffer.from(record);
    renamed.write(text.replace('"cases.last"', '"eyes.lasts"'), 4, 'utf8');
    expect(() => caseSectionsOf(renamed)).toThrow(/does not know, and would drop it: eyes\.lasts/u);
    expect(() => sharedRecord(renamed)).toThrow(/eyes\.lasts/u);
    expect(() => withCaseSections(renamed, {})).toThrow(/eyes\.lasts/u);
  });
});

describe('a record that kept no cases', () => {
  const record = encodeTestCoverage(COVERAGE);

  it('says so, and so does a record that is not there', () => {
    expect(keepsCases(at(record))).toBe(false);
    expect(keepsCases(join(dir ?? tmpdir(), 'absent.bin'))).toBe(false);
  });

  it('is not told from a file whose header does not read, whose cases are unknown, not none', () => {
    expect(keepsCases(at(Buffer.from([1, 0])))).toBeUndefined();
    expect(keepsCases(at(Buffer.from('not a record')))).toBeUndefined();
  });

  it('is not told from a header that parses but lays out sections its reader refuses', () => {
    const header = Buffer.from(record).readUInt32LE(0);
    for (const refused of [sections({}), record.subarray(0, 4 + header)]) {
      expect(() => caseSectionsOf(refused)).toThrow(/not a variance-authority test coverage artifact/u);
      expect(keepsCases(at(refused))).toBeUndefined();
    }
  });

  it('keeps neither Eyes nor cases alone where its header lays out sections its reader refuses', () => {
    const kept = recordOfCases({ index: encodeExecutionIndex(INDEX), eyes: Buffer.from('{}') });
    const cut = kept.subarray(0, 4 + kept.readUInt32LE(0));
    expect(keepsEyes(at(kept))).toBe(true);
    expect(withoutCoverage(at(kept))).toBe(true);
    expect(keepsEyes(at(cut))).toBe(false);
    expect(withoutCoverage(at(cut))).toBe(false);
    expect(keepsCases(at(cut))).toBeUndefined();
  });

  it('keeps no Eyes where no record is there, nor where its header does not read', () => {
    const empty = at(Buffer.alloc(0));
    expect(keepsEyes(join(dirname(empty), 'absent.bin'))).toBe(false);
    expect(keepsEyes(empty)).toBe(false);
    expect(keepsEyes(at(Buffer.from('not a record')))).toBe(false);
  });

  it('is handed to the index reader as it is, which refuses it on its own terms', () => {
    expect(recordedCases(record)).toBe(record);
  });

  it('keeps no Eyes, as a case index on its own keeps none', () => {
    expect(recordedEyesOf(record)).toBeUndefined();
    expect(recordedEyesOf(encodeExecutionIndex(INDEX))).toBeUndefined();
  });

  it('crosses as it is', () => {
    expect(sharedRecord(record)).toBe(record);
  });
});

describe('a case index on its own', () => {
  it('is read as itself', () => {
    const index = encodeExecutionIndex(INDEX);
    expect(recordedCases(index)).toBe(index);
    expect(decodeExecutionIndex(index)).toEqual(decodeExecutionIndex(recordedCases(index)));
  });
});

describe('an Eyes section', () => {
  it('refuses a row that names no case and attempt, rather than keeping a journal nothing can join', () => {
    const section = (row: unknown) => Buffer.from(JSON.stringify({ version: 1, watched: [], journals: [row] }));
    expect(decodeRecordedEyes(section({ case: 'a', attempt: 1, journal: {} })).journals).toHaveLength(1);
    for (const row of [{ case: '', attempt: 1, journal: {} }, { case: 'a', attempt: 0, journal: {} }, { case: 'a', attempt: 1 }]) {
      expect(() => decodeRecordedEyes(section(row))).toThrow('holds a row that names no case and attempt');
    }
  });
});
