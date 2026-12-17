// compass: variance-authority.reach.crossings
import { describe, expect, it } from 'vitest';
import { decodeCaseEndpoints, encodeCaseEndpoints, endpointsColumn, type AskedEndpoint } from './case-endpoints.js';
import { pagesAcross } from './case-visits.js';

const ASKED: readonly AskedEndpoint[] = [
  { method: 'GET', path: '/api/cart', answer: 'mocked' },
  { method: 'POST', path: '/api/a%20b/prix é', answer: 'server' },
  { method: 'GET', path: '/api/price', answer: 'cached' },
  { method: 'GET', path: '/api/out' },
];

describe('the endpoints of a case as the index stores them', () => {
  it('reads back what was asked, in order, with who answered and where nobody is known to have', () => {
    expect(decodeCaseEndpoints(encodeCaseEndpoints(ASKED))).toEqual(ASKED);
  });

  it('tells a case that asked none from one whose endpoints were not kept', () => {
    expect(decodeCaseEndpoints(encodeCaseEndpoints([]))).toEqual([]);
    expect(decodeCaseEndpoints(encodeCaseEndpoints(undefined))).toBeUndefined();
    expect(endpointsColumn([undefined, undefined])).toEqual({});
  });

  it('refuses bytes it did not write', () => {
    const whole = encodeCaseEndpoints(ASKED);
    expect(() => decodeCaseEndpoints(whole.subarray(0, -1))).toThrow();
    expect(() => decodeCaseEndpoints(Uint8Array.of(...whole, 0))).toThrow();
    expect(() => decodeCaseEndpoints(Uint8Array.of(1, 9, 5, ...Buffer.from('GET /')))).toThrow();
  });

  it('keeps the later source\'s list whole, even one that asked nothing', () => {
    expect(pagesAcross({ endpoints: ASKED }, { endpoints: [] })).toEqual({ endpoints: [] });
    expect(pagesAcross({ endpoints: ASKED }, {})).toEqual({ endpoints: ASKED });
    expect(pagesAcross({}, {})).toEqual({});
  });
});
