import { expect, it } from 'vitest';

const { default: storyTap } = (await import('../../dist/instrument/story-tap.cjs')) as {
  default: typeof import('../instrument/story-tap.cjs');
};
const { default: realm } = (await import('../../dist/test-selection/collector-realm.cjs')) as {
  default: typeof import('./collector-realm.cjs');
};

it('installs a tap with call evidence when the realm records stories', () => {
  const coverage: { __VA__?: unknown } = {};
  const story: { __VA__?: unknown } = {};
  expect(realm.attach(coverage, false).root).toBe(coverage.__VA__);
  expect(storyTap.tapOf(coverage.__VA__)).toBeUndefined();

  const engine = realm.attach(story, false, true);
  const tap = storyTap.tapOf(story.__VA__);
  expect(tap?.engine).toBe(engine);
  expect(tap?.read().evidence).toBeTypeOf('function');
});
