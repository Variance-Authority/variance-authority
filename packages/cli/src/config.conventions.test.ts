import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.js';

/** Which conventions name a route: each on unless `false` says otherwise. */

const BASE = {
  project: 'acme',
  profile: 'chromium',
  viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
  retention: 'ephemeral',
  subjects: { kind: 'list', ids: ['a'], collector: 'c.mjs' },
  fonts: [],
  report: 'run.json',
};

const OPTIONS = { baseDir: '/tmp', source: 'variance.config.json' };

describe('the conventions field', () => {
  it.each([true, false])('takes each convention as %s', (read) => {
    expect(() => parseConfig({ ...BASE, conventions: { next: read, 'react-router': read, 'tanstack-router': read } }, OPTIONS)).not.toThrow();
  });

  it.each([
    ['a value that is neither true nor false', { next: 'off' }, 'conventions.next'],
    ['a convention nothing reads', { nuxt: false }, 'conventions.nuxt'],
    ['a list', ['next'], 'conventions'],
  ])('refuses %s, by the field', (_, conventions, field) => {
    expect(() => parseConfig({ ...BASE, conventions }, OPTIONS)).toThrow(expect.objectContaining({ field }) as Error);
  });
});
