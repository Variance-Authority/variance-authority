import { expect, test } from './guest.mjs';

test('is handed a page of a context of its own', async ({ guest }) => {
  await guest.goto('/?locale=de');
  await expect(guest.getByTestId('quote')).toHaveText('1200 EUR');
});
