// compass: variance-authority.reach
import { expect, it } from 'vitest';
import { attemptsSection } from './__fixtures__/attempts.js';
import { decodeAttempts } from './attempts-bytes.js';

it('reads without the addon each case’s attempts as the addon lays them, at its row of the index', () => {
  const failed = { attempt: 1, ended: 'failed', duration: 12, message: 'late' };
  const passed = { attempt: 2, ended: 'passed', duration: 9 };
  expect(decodeAttempts(attemptsSection([{ case: 'two', ...failed }, { case: 'two', ...passed }], ['one', 'two']))).toEqual([null, [failed, passed]]);
});
