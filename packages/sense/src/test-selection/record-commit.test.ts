import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordOfCases } from './case-record.js';
import { encodeTestCoverage } from './format.js';
import { recordMadeAt, recordedCommit } from './record-commit.js';

const MADE = 'a'.repeat(40);
const covered = (commit?: string) => encodeTestCoverage({ version: 3, instrumentation: 'fixture', ...(commit === undefined ? {} : { commit }), tests: [], modules: [] });
const cases = (last: string) => recordOfCases({ last: Buffer.from(last) });
const RUN = JSON.stringify({ commit: MADE, at: '2026-11-12T21:13:48.631Z', files: ['test/ran.test.ts'], cases: [] });

let home: string;
let file: string;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-record-commit-'));
  file = join(home, 'coverage.bin');
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

describe('the commit a record names', () => {
  it.each([
    ['its coverage names', () => covered(MADE), MADE, MADE],
    ['its last run names, for cases without coverage, which number no line', () => cases(RUN), MADE, undefined],
    ['neither names', () => covered(), undefined, undefined],
    ['no run names, for cases without coverage or a last run', () => recordOfCases({ index: Buffer.from('cases') }), undefined, undefined],
  ])('is the one %s', async (_, bytes, made, numbered) => {
    await writeFile(file, bytes());

    expect(await recordMadeAt(file)).toBe(made);
    expect(await recordedCommit(file)).toBe(numbered);
  });

  it.each([
    ['the record', () => Buffer.from('unreadable')],
    ['the run it names last', () => cases('{')],
  ])('is refused, not absent, when %s does not read', async (_, bytes) => {
    await writeFile(file, bytes());

    await expect(recordMadeAt(file)).rejects.toThrow();
    expect(await recordedCommit(file)).toBeUndefined();
  });
});
