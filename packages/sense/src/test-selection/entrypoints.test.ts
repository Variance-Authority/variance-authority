import { describe, expect, it } from 'vitest';
import { EntrypointsError, parseEntrypoints } from './entrypoints.js';

describe('parseEntrypoints', () => {
  it.each([
    [[], /an object from a directory/],
    [{}, /declares no directory/],
    [{ app: [] }, /non-empty array/],
    [{ app: ['../x.ts'] }, /non-empty array/],
    [{ '../app': ['x.ts'] }, /not a directory inside the repository/],
    [{ app: ['x.ts'], './app': ['y.ts'] }, /a second time/],
  ])('refuses %j', (value, said) => {
    expect(() => parseEntrypoints(value, 'variance.config.json')).toThrow(EntrypointsError);
    expect(() => parseEntrypoints(value, 'variance.config.json')).toThrow(said);
  });
});
