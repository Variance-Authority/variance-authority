// compass: variance-authority.reach
import { expect, it, vi } from 'vitest';
import { listedChange } from './covering-since.js';

vi.mock('@variance-authority/sense/checkout', async (original) => ({
  ...(await original<object>()),
  diffLines: () => {
    throw new Error('a patch is read as the native addon reads one, which is not installed');
  },
}));

it('names the addon that did not load, rather than a ref to check, when a change cannot be read', async () => {
  await expect(listedChange('HEAD', process.cwd())).rejects.toThrow('which is not installed');
});
