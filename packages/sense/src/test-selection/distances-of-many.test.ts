import { describe, expect, it, vi } from 'vitest';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { layerCoverage, layerRecords } from './__fixtures__/layers.js';
import { testsReachingFromView } from './at-source.js';
import { distanceFromView, distancesFromView } from './distance.js';
import { encodeTestCoverage } from './format.js';
import { openTestCoverage } from './format-view.js';

const relations = relationsOfFiles(layerRecords);
const opened = () => openTestCoverage(encodeTestCoverage(layerCoverage));

describe('distances from several places at once', () => {
  const files = layerCoverage.modules.map((module) => module.file);
  const from = (coverage: ReturnType<typeof opened>, file: string) => {
    const { tests, because } = testsReachingFromView(coverage, { file });
    return { whole: [], entered: tests.map((test) => test.test), unread: [], stale: [], because };
  };

  it('places each as it is placed when asked alone, in the order asked', () => {
    const coverage = opened();
    const asked = files.map((file) => from(coverage, file));
    const together = distancesFromView(coverage, asked, { relations });

    expect(files.length).toBeGreaterThan(2);
    expect(together.some((distances) => distances.some((distance) => distance.hops !== undefined))).toBe(true);
    expect(together).toEqual(asked.map((narrowing) => distanceFromView(coverage, narrowing, { relations })));
  });

  it('reads the tests of every region as often for all of them as for one', () => {
    const coverage = opened();
    const asked = files.map((file) => from(coverage, file));
    const members = vi.spyOn(coverage.crossings, 'members');
    distancesFromView(coverage, asked.slice(0, 1), { relations });
    const one = members.mock.calls.length;
    members.mockClear();
    distancesFromView(coverage, asked, { relations });

    expect(one).toBeGreaterThan(0);
    expect(members.mock.calls.length).toBe(one);
  });

  it('answers nothing for no place', () => {
    expect(distancesFromView(opened(), [], { relations })).toEqual([]);
  });
});
