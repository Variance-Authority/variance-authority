# Why `playwright test --only-changed` does not notice your app code

`--only-changed` makes Playwright run the spec files that you changed, and the
spec files that import something you changed. A checkout spec may import its
page object, but it reaches the payment component by opening `/checkout`, so an
edit to that component does not select it. Most end-to-end specs are like this:
they do not import the application they test. This page shows where the
connection is lost and three ways to handle it.

Written in December 2026 from public sources. Playwright and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## One import and one URL

Here is such a checkout spec:

```ts
import { expect, test } from '@playwright/test';
import { CheckoutPage } from './pages/checkout';

test('a card payment is confirmed', async ({ page }) => {
  await page.goto('/checkout');
  await new CheckoutPage(page).payByCard();
  await expect(page.getByText('Payment received')).toBeVisible();
});
```

It depends on `./pages/checkout`, which it imports. It also depends on the
component behind `/checkout`, but that dependency is a URL: a browser opens it,
and a server answers.

[`--only-changed`](https://playwright.dev/docs/test-cli) follows only the first.
It works with Git only, and takes the list of changed files from there. Without
a value, those are your uncommitted files. With a value, such as
`--only-changed=origin/main`, they are the files changed between that commit and
`HEAD`.
Playwright then follows the imports of your test files, so a changed page object
or fixture selects every spec that imports it. No import graph contains the URL,
so when you edit the payment component, this spec is not in the list.

## Run the short list first, then everything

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

`fetch-depth: 0` matters because the default checkout has one commit, so the
base branch is not there to compare with, and the first step fails.

After an edit to the payment component, it is the second step that runs the
checkout spec. The first step works well for its own purpose: a spec you just
wrote or edited fails in the first minute instead of the twentieth. It does not
reduce the total, because the second step runs everything. To run less,
something has to connect the spec to the component.

## Write the missing connection by hand

A component test that imports the component already has that connection. For the
other specs, teams often write it themselves: they tag specs by area, such as
`@checkout`, and a CI script chooses tags from the changed folders. The map is
yours to maintain, and it stops helping at a shared button that appears in every
area.

## Record it while the browser runs

The import graph does not contain the payment component, but the browser runs it
during the test, and Variance Authority records that. Your test build contains
small probes, and each spec that opens a page reports the functions and branches
the page ran. An edit to the payment component then selects the specs that ran
the changed part of it, and [Playwright does not load the
others](../playwright.md#leave-out-the-spec-files-a-change-did-not-reach).

This asks more of you than a flag does:

- A plugin in the bundler of your test build: Vite, Rspack or webpack.
- One recorded run of all specs, and [a place to keep the
  record](../sharing.md).
- Extra setup if you also want the code of a
  [service behind the page](../../packages/playwright-test/README.md#recording-what-a-service-executed)
  to select specs.

Selection is per spec file. A spec that failed, or whose page left for another
origin, has an incomplete record, so it runs every time until a complete one
exists. A change that no record can show, such as a different response from a
service you do not record, [selects
nothing](../selection-safety.md#what-no-record-shows), so a full run on your
main branch stays necessary here as well.

## When you need neither a map nor a record

Stay with `--only-changed` if the full suite after it is short enough for every
pull request, or if most of your edits are to the tests. Stay with it too if
your specs test a site you do not build yourself, because without a build you
control there is nowhere to put a probe.
