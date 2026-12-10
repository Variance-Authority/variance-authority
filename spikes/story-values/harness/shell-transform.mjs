// Sensitivity run only: test files get probes too, so a story holds the test file's own stops.
const real = await import(new URL('test-selection/jest-transform.js', process.env.SENSE_DIST).href);
const untested = (o) => ({ ...o, config: { ...o.config, testMatch: [], testRegex: [] } });
export default {
  async createTransformer(options) {
    const t = await (real.default ?? real).createTransformer(options);
    return { ...t, canInstrument: t.canInstrument,
      ...Object.fromEntries(['process', 'processAsync', 'getCacheKey', 'getCacheKeyAsync'].filter((k) => t[k]).map((k) => [k, (s, p, o) => { const r = t[k](s, p, untested(o)); return k === 'getCacheKey' ? `${r}s` : r; }])) };
  },
};
