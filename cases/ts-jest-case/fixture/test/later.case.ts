import { expect, it } from '@jest/globals';
import { later } from '../src/later';

it('doubles later', (done) => {
  later(2, (result) => {
    expect(result).toBe(4);
    done();
  });
});
