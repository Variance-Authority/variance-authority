import { expect, it, vi } from 'vitest';

vi.mock('../addon.js', async (original) => ({
  ...(await original<typeof import('../addon.js')>()),
  native: () => ({}),
}));

const { parseRead } = await import('./break-text.js');

it('refuses an addon built before `parseDialect` rather than parse in the extension default, which reads JSX in a `.js` file as an error', () => {
  expect(() => parseRead('lock.js', 'const lock = <div />;\n')).toThrow('build the scanner again');
});
