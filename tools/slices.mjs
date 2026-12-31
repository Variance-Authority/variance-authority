/** Where the suite's tests live, and what each slice runs: read by `vitest.config.mts`. */

import { configDefaults } from 'vitest/config';

/**
 * Where tests live. A slice is these places narrowed by a marker in the file
 * name, so a file says which slice it is in and no list has to.
 */
export const PLACES = [
  'site/app/**/*.test.{ts,tsx}',
  'packages/*/src/**/*.test.{ts,tsx}',
  'packages/*/test/**/*.test.ts',
  'examples/*/src/**/*.test.{ts,tsx}',
  'cases/*/src/**/*.test.{js,ts,tsx}',
  // One exploration to a TLA+ plan. Its subject is the model, and nothing else under `tools/` has one.
  'tools/tla-test-plans/*.test.ts',
];

/** Each slice's marker; the unit slice has none. */
export const MARKERS = { unit: undefined, integration: 'integration', chromium: 'chromium' };

/** The cores one worker of the integration slice has: what a test there starts shares them. */
export const INTEGRATION_CORES = 4;

const OTHERS = Object.values(MARKERS).filter((marker) => marker !== undefined);

/** The globs a slice runs. */
export function includeOf(name) {
  const marker = MARKERS[name];
  return marker === undefined ? PLACES : PLACES.map((place) => place.replace('*.test.', `*.${marker}.test.`));
}

/**
 * The globs a slice does not run: Vitest's own, and for the unit slice every
 * file another slice's marker names.
 */
export function excludeOf(name) {
  const others = MARKERS[name] === undefined ? OTHERS.map((other) => `**/*.${other}.test.*`) : [];
  return [...configDefaults.exclude, ...others];
}

