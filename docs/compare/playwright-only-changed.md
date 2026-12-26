# Why `playwright test --only-changed` does not notice your app code

`--only-changed` makes Playwright run the spec files that you changed, and the
spec files that import something you changed. Most end-to-end specs do not import
the application they test, so an edit to the application often selects nothing.
This page shows where the connection is lost and three ways to handle it.

Written in December 2026 from public sources. Playwright and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What the flag compares

[`--only-changed`](https://playwright.dev/docs/test-cli) without a value uses
your uncommitted files. With a value, such as `--only-changed=origin/main`, it
uses the files changed between that commit and `HEAD`. It works with Git only.
Playwright then follows the imports of your test files, so a changed page object
or fixture selects every spec that imports it.

Look at the imports of a typical spec:

```ts
import { expect, test } from '@playwright/test';
import { CheckoutPage } from './pages/checkout';

test('a card payment is confirmed', async ({ page }) => {
  await page.goto('/checkout');
  await new CheckoutPage(page).payByCard();
  await expect(page.getByText('Payment received')).toBeVisible();
});
```

The spec depends on `./pages/checkout`. It also depends on the component behind
`/checkout`, but that dependency is a URL, not an import. A browser opens it,
and a server answers. No import graph contains it. Edit the payment component,
and this spec is not in the list.

## Use it to fail early

Playwright's own [CI guide](https://playwright.dev/docs/ci) presents the flag as
a first step. Run the changed specs, then run the whole suite, because the
dependency graph can miss tests.

```yaml
- uses: actions/checkout@v6
  with:
    fetch-depth: 0
# install Node, your dependencies and the browsers here
- run: npx playwright test --only-changed=origin/$GITHUB_BASE_REF
  if: github.event_name == 'pull_request'
- run: npx playwright test
```

`fetch-depth: 0` matters. The default checkout has one commit, so the base
branch is not there to compare with, and the first step fails.

This works well for its purpose: a spec you just wrote or edited fails in the
first minute instead of the twentieth. It does not reduce the total, because the
second step runs everything.

## Connect specs to the app by hand

Component tests that import the component have the missing edge. For the rest,
teams often tag specs by area, such as `@checkout`, and choose tags from the
changed folders in a CI script. The map is yours to maintain. A shared button
that appears in every area is where such a map stops helping.

## Connect them by what the browser ran

Variance Authority records the connection. Your test build
contains small probes, and each spec that opens a page reports the functions and
branches the page ran. An edit to the payment component then selects the specs
that ran the changed part of it, and [Playwright does not load the
others](../playwright.md#leave-out-the-spec-files-a-change-did-not-reach).

This asks more of you than a flag does:

- A plugin in the bundler of your test build: Vite, Rspack or webpack.
- One recorded run of all specs, and [a place to keep the
  record](../sharing.md).
- Extra setup if you also want the code of a
  [service behind the page](../../packages/playwright-test/README.md#recording-what-a-service-executed)
  to select specs.

A spec that failed, or whose page left for another origin, has an incomplete
record and runs every time until a complete one exists. Selection is per spec
file. A change that no record can show, such as a different response from a
service you do not record, [selects
nothing](../selection-safety.md#what-no-record-shows). So a full run on your
main branch stays necessary here as well.

## When the flag is enough

Stay with `--only-changed` if the full suite after it is short enough for every
pull request, if your specs test a site you do not build yourself, or if most of
your edits are to the tests. Without a build you control, there is nowhere to
put a probe.
