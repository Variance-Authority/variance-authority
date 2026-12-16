// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { attemptsSection } from './__fixtures__/attempts.js';
import { decodeAttempts } from './attempts-bytes.js';
import { attemptsKept } from './attempts-kept.js';
import { compress, TEXT } from './column-codec.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';

const CASES = ['one', 'two'];
const index = encodeAsSetExecutionIndex({ tests: CASES.map((id) => ({ id, file: 'a.test.ts', name: id, stopped: false })), modules: [] });
const packed = (section: unknown) => compress(Buffer.from(JSON.stringify(section)), TEXT);
const failed = { attempt: 1, ended: 'failed', duration: 12, message: 'late' };
const passed = { attempt: 2, ended: 'passed', duration: 9 };
const section = attemptsSection([{ case: 'two', ...failed }, { case: 'two', ...passed }], CASES);

describe('the attempts section read without the addon', () => {
  it('holds each case’s attempts at its row of the index', () => {
    expect(decodeAttempts(section, CASES.length)).toEqual([null, [failed, passed]]);
  });

  it.each([
    ['as the addon lays it', section, true],
    ['of another version', packed({ version: 1, cases: [null, null] }), false],
    ['laid over an index of another length', packed({ version: 2, cases: [null] }), false],
    ['with an attempt counted from nothing', packed({ version: 2, cases: [null, [{ attempt: 0, ended: 'passed' }]] }), false],
    ['with no list of cases', packed({ version: 2 }), false],
    ['stored as plain text', Buffer.from('{"version":1,"attempts":[]}'), false],
    ['cut short', section.subarray(0, 9), false],
  ])('is kept or not as the addon says: %s', (_, bytes, kept) => {
    expect([decodeAttempts(bytes, CASES.length) !== undefined, attemptsKept(bytes, index)]).toEqual([kept, kept]);
  });
});
