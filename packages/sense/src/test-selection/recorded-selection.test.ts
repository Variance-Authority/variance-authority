import { describe, expect, it, vi } from 'vitest';
import { readLockfile } from '../lock/read.js';
import { atDistance, distanceRange } from './at-distance.js';
import { formatProbeNote } from './reading-lines.js';
import { enteredSelectionLines, recutSelection, selectRecorded, selectionJourneyConversion } from './recorded-selection.js';
import { ignoreExpressions, ignoreMatcher } from './route.js';

vi.mock('../addon.js', () => ({
  native: () => ({}),
  nativeRefusal: () => undefined,
}));

describe('selection with an addon older than the reader', () => {
  it.each([
    ['journey conversion', () => selectionJourneyConversion('journey.va', undefined, false, false), 'selectionJourneyConversion'],
    ['recorded selection', () => selectRecorded({ root: '.', ci: false, noGit: false }), 'selectRecorded'],
    ['selection cuts', () => recutSelection('{}', { atDistance: '0-' }), 'recutSelection'],
    ['case line selection', () => enteredSelectionLines('{}'), 'enteredSelectionLines'],
    ['distance parsing', () => distanceRange('0-'), 'parseDistanceRange'],
    ['distance cuts', () => atDistance([], 0, 1), 'cutMeasuredDistance'],
    ['ignore matching', () => ignoreMatcher(['src/*.ts']), 'suite ignore matcher'],
    ['ignore compilation', () => ignoreExpressions(['src/*.ts']), 'suite ignore compiler'],
    ['lockfile reading', () => readLockfile('yarn.lock', ''), 'install reader'],
    ['probe notes', () => formatProbeNote('coverage.va', 'old'), 'is older than this package'],
  ] as const)('reports the missing native capability for %s', (_reading, ask, missing) => {
    expect(ask).toThrow(missing);
  });
});
