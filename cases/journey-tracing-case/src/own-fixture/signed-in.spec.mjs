import { expect, test } from './guest.mjs';

test('signs in through a call', async ({ signedIn }) => {
  await signedIn.goto('/?locale=en');
  await expect(signedIn.getByTestId('quote')).toHaveText('1200 USD');
});
