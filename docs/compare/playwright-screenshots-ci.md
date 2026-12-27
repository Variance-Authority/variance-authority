# Why Playwright's `toHaveScreenshot` passes on your laptop and fails in CI

Suppose a test called `empty cart` passes on a Mac and fails on its first run in
CI, although the cart is the same. Playwright's `toHaveScreenshot` compares the
page with a picture stored in your repository, and it keeps a separate picture
for each browser and operating system. The name of that picture explains the
failure, and there are three ways to make your laptop and CI use the same one.

Written in December 2026 from public sources. Playwright and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The picture that CI looks for

On the Mac, the approved picture of the empty cart is stored here:

```text
cart.spec.ts-snapshots/
  empty-cart-1-chromium-darwin.png
```

The name has the test's title, the number of the screenshot in that test, the
browser or project, and the platform, where `darwin` is macOS. A Linux runner
therefore looks for `empty-cart-1-chromium-linux.png`. It does not find that
file, so it writes one and
[fails the test](https://playwright.dev/docs/test-snapshots), because there was
nothing to compare with.

So the first failure is not a visual difference in the cart. The Linux picture
has never been approved, and what you have to decide is which machine makes the
pictures that you approve.

## Three ways to get an approved Linux picture

1. **Make every picture in one container.** Run `--update-snapshots` inside the
   same Playwright image that CI uses. Everybody needs Docker, and you commit
   only the Linux files.
2. **Make the pictures in CI.** A job you start by hand runs the update and
   commits the result to your branch. Nobody needs Docker, but each update waits
   for a job.
3. **Store both.** The macOS and Linux pictures are both in the repository, and
   each interface change has to update both sets.

Removing `{platform}` from `snapshotPathTemplate` is not a fourth way. Both
machines then use one `empty-cart` file, but they still draw text differently,
so you would have to raise `maxDiffPixels` or `threshold` until the fonts pass,
and a small real change can pass with them.

## What the file name leaves out

Even when every picture is made on Linux, the same operating system is sometimes
not enough. Playwright says that the browser version, the settings, the
hardware, the power source and headless mode can also change the result, and
`empty-cart-1-chromium-linux.png` names the project and the operating system,
and none of these.

That matters when the test fails later, with an approved picture in place. A
picture from a different machine and a picture of a different button look the
same to a test that has one stored file: some pixels differ.

## Keeping the machine beside the picture

Variance Authority stores the browser build, platform, scale and fonts beside
each baseline. It still compares pictures from two machines, but [the report
names the fields that differ](../start-storybook.md#running-this-in-ci), so you
learn that the fonts changed before you look for a bug in your CSS.

It can run in the `empty cart` test itself, next to the assertion you have:

```ts
import { expect, test } from '@playwright/test';
import { assertUnchanged, observe } from '@variance-authority/playwright-test';

test('empty cart', async ({ page }, testInfo) => {
  await page.goto('/cart');
  await expect(page).toHaveScreenshot();

  const cart = page.getByTestId('cart');
  const seen = await observe(page, cart, testInfo, { subjectId: 'cart/empty' });
  assertUnchanged(seen);
});
```

This does not make two operating systems draw the same letter, so you still need
one container, or one machine that paints for everybody. It also has a cost: by
default it paints the cart a second time in another page, so the test takes
longer and the page's files must still be available. And it observes one element
that you name, here the cart, not the whole page. [The set-up for both ways of
capturing](../replacing.md#alongside-expectpagetohavescreenshot) is on its own
page.

## Stay with the built-in assertion

`toHaveScreenshot` is already installed, needs no service, and retries until two
screenshots in a row match. Stay with it alone when:

- you have a few dozen pictures, and one person can look at every difference;
- all pictures are made in one container, so the operating system and the
  fonts stay the same;
- a reviewer can see from the image which part of the code to open.

Add something when the last point stops being true.
