# Mobile example

This directory is the executable source of the picture on
[Mobile visual regression testing](../../docs/mobile-visual-testing.md). One
checkout page is observed on three devices: a desktop window, a Pixel 7, and the
same Pixel 7 on its side. Then one CSS rule is deleted, the one that makes the
button taller on a touch screen:

```css
@media (pointer: coarse) { button { padding: 18px } }
```

The desktop image does not change. Both phone images do.

## What it produces

`generate` runs `variance run` on the page, `variance accept --all` to keep the
three images as baselines, `variance run` again on the same page, and
`variance run` on the page without the rule. It pushes the last run to a
[review service](../../packages/tribunal) on this machine and photographs what
the reviewer sees. The files are committed in [`artifacts/`](artifacts).

| Device | Kept baseline | This run |
| --- | --- | --- |
| Pixel 7 | ![Checkout on a phone, with a tall Pay now button.](artifacts/images/checkout-pixel-7.before.webp) | ![The same checkout with a shorter Pay now button.](artifacts/images/checkout-pixel-7.after.png) |
| Pixel 7, landscape | ![Checkout on a phone on its side, with a tall Pay now button.](artifacts/images/checkout-pixel-7-landscape.before.webp) | ![The same checkout with a shorter Pay now button.](artifacts/images/checkout-pixel-7-landscape.after.png) |
| Desktop | unchanged, so the report has no baseline copy | ![Checkout in a desktop window.](artifacts/images/checkout-desktop.after.png) |

The reviewer sees each phone as a change of its own, with its own decision:

![The review service with two phone images waiting for a decision, and the Pixel 7 baseline beside the new image.](artifacts/tribunal.png)

[`run.json`](artifacts/run.json) is the run report, and
[`report.txt`](artifacts/report.txt) is what `variance` prints for it.

## What it does not show

The three devices are Playwright's descriptions of them, painted by Chromium on
one computer. No phone takes part, and no page is painted by WebKit. The page
has no components, so the report names none as the cause.

## Run it

You need a checkout, `yarn install`, `yarn build`, and a Chromium binary from
`npx playwright install chromium`. From the repository root:

```bash
yarn workspace @variance-authority/example-mobile-case generate
```

It prints the report and rewrites `artifacts/`. The Vitest file runs the same
commands and checks each device's verdict, and that approving the Pixel 7 leaves
its landscape image undecided:

```bash
yarn vitest run --config vitest.chromium.config.mts examples/mobile-case/src/mobile.chromium.test.ts
```

Without a Chromium binary it skips its cases, with a note.

## The files

| Path | What it is |
| --- | --- |
| [`page/checkout.html`](page/checkout.html) | The checkout page. |
| [`collector/index.mjs`](collector/index.mjs) | The collector `variance run` loads: opens the page once per device, all in one browser, and returns each document. |
| [`src/page-agent.js`](src/page-agent.js) | The script the collector runs inside the page to read it. |
| [`variance.config.json`](variance.config.json) | The project, with its baselines in `.variance/baselines`. |
| [`scripts/run-case.mjs`](scripts/run-case.mjs) | Runs the `variance` commands and the review service. |
| [`scripts/generate.mjs`](scripts/generate.mjs) | Copies the run's files to `artifacts/` and photographs the review page. |
| [`src/mobile.chromium.test.ts`](src/mobile.chromium.test.ts) | The Vitest file above. |
