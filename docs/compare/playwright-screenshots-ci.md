# Why `toHaveScreenshot` passes on your laptop and fails in CI

Playwright's `toHaveScreenshot` compares the page with a picture stored in your
repository, and there is a separate picture for each browser and operating
system. This page explains the file name, why the first CI run fails, and three
ways to make your laptop and CI use the same picture.

Written in December 2026 from public sources. Playwright and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Read the file name first

```text
cart.spec.ts-snapshots/
  empty-cart-1-chromium-darwin.png
```

The name has the test's title, the number of the screenshot in that test, the
browser or project, and the platform. `darwin` is macOS. A Linux runner looks
for `empty-cart-1-chromium-linux.png`, does not find it, writes it, and
[fails the test](https://playwright.dev/docs/test-snapshots), because there was
nothing to compare with.

So the first failure is not a visual difference. The Linux picture has never
been approved.

## Three ways to agree on one machine

1. **Make every picture in one container.** Run `--update-snapshots` inside the
   same Playwright image that CI uses. Everybody needs Docker, and you commit
   only the Linux files.
2. **Make the pictures in CI.** A job you start by hand runs the update and
   commits the result to your branch. Nobody needs Docker, but each update waits
   for a job.
3. **Store both.** The macOS and Linux pictures are both in the repository, and
   each interface change has to update both sets.

Removing `{platform}` from `snapshotPathTemplate` is not a fourth way. Both
machines then use one file, but they still draw text differently. You would have
to raise `maxDiffPixels` or `threshold` until the fonts pass, and a small real
change can pass with them.

The same operating system is sometimes not enough. Playwright says that the
browser version, the settings, the hardware, the power source and headless mode
can also change the result. The file name has none of these.

## When the machine did change

With one stored file, a picture from a different machine and a picture of a
different button look the same to a test: some pixels differ. Variance
Authority stores the browser build, platform, scale and fonts
beside each baseline. It still compares pictures from two machines, and [the
report names the fields that differ](../start-storybook.md#running-this-in-ci).
You learn that the fonts changed before you look for a bug in your CSS.

It can run in the test you have, next to the assertion:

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

This does not make two operating systems draw the same letter. You still need
one container, or one machine that paints for everybody. By default it paints
the cart a second time in another page, so the test takes longer and the page's
files must still be available. It also observes one element that you name, not
the whole page. [The set-up for both ways of
capturing](../replacing.md#alongside-expectpagetohavescreenshot) is on its own
page.

## Stay with the built-in assertion

`toHaveScreenshot` is already installed, needs no service, and retries until two
screenshots in a row match. It is enough when:

- you have a few dozen pictures, and one person can look at every difference;
- all pictures are made in one container, so the machine never changes;
- a reviewer can see from the image which part of the code to open.

Add something when the last point stops being true.
