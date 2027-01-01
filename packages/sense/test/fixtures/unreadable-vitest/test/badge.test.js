import { expect, it } from 'vitest';
import Badge from '../lib/Badge.vue';

it('shows the limit', () => {
  expect(Badge.render()).toBe(10);
});
