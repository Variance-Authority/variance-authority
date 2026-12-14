# Read a visual report when no pixels changed

Change the markup of an account page without changing how it looks. You’ll see
why the result can be `unchanged` and where to find the document change in
the same report.

## Create the example page

You need Node.js 22.15 or newer and npm. Create a new project and install the
[CLI](../packages/cli/README.md#install), the
[route collector](../packages/route-collector/README.md) and Chromium.

```bash
mkdir review
cd review
npm init -y
npm install --save-dev @variance-authority/cli @variance-authority/route-collector
npx playwright install chromium
mkdir site
```

Keep your shell in `review`. Save this page in `site/account.html`.

```html
<!doctype html>
<main>
  <div data-component="AccountCard">Your plan is active.</div>
</main>
```

## Capture the page

Save the following code in `routes.mjs`. The collector serves the files under
`site` and captures the `main` element. You don’t need to start a server.

```js
import { routeCollector } from '@variance-authority/route-collector';

export default routeCollector({ directory: './site', roots: ['main'] });
```

Save this configuration in `variance.config.json`. With [durable
retention](placement.md), you can approve the first image as the baseline
for later comparisons.

```json
{
  "project": "account",
  "profile": "chromium",
  "viewport": { "width": 320, "height": 176 },
  "retention": "durable",
  "subjects": { "kind": "collector", "collector": "routes.mjs" },
  "baselines": { "kind": "directory", "root": ".variance/baselines" },
  "fonts": [],
  "report": ".variance/report.json"
}
```

Run the comparison.

```bash
npm exec -- variance run
```

Look for `1 new` and `[new] account`. The collector found `account.html` and
there’s no approved image for it yet. The `react-root-absent` warning is
expected here. This page is plain HTML, so the collector found no React
components to name.

## Keep the first capture

Write an HTML report beside the JSON report so the image links work.

```bash
npm exec -- variance report --format html > .variance/report.html
```

Open `.variance/report.html` in your browser. Check that the image for
`account` shows “Your plan is active.” If the image is wrong, correct the
page and repeat the capture and review.

Once the image is right, approve just `account`.

```bash
npm exec -- variance accept account
```

```text
accepted 1 subject(s)
  [accepted] account — images/account.after.png
```

That’s the image you reviewed. The CLI saved it as the baseline without
rendering the page again.

## Change the markup

Replace `site/account.html` with this version. The message is now inside a
section labelled “Account”. The words on screen stay the same.

```html
<!doctype html>
<main>
  <section data-component="AccountCard" aria-label="Account">Your plan is active.</section>
</main>
```

What do you expect to change in the report? Run the comparison again.

```bash
npm exec -- variance run
```

You should see `1 unchanged`. The run updated `.variance/report.json`. The
HTML file still describes the first run and links to images the new run
can replace.

## Read both signals

Open `.variance/report.json` and find `account` under `observations`. Look
for these fields in that entry.

```json
{
  "subject": "account",
  "verdict": "unchanged",
  "changedPixels": 0,
  "signals": {
    "document": "changed",
    "pixels": "unchanged"
  }
}
```

The captured document changed when you replaced the `div` with a labelled
`section`. The browser painted the same pixels. For this route, the
image determines the `unchanged` verdict.

There’s no browser accessibility result in this entry. To check how the
browser exposes the new section, [observe the same part of the page in
Playwright](start-playwright.md#observe-the-state). That integration also
compares the browser’s accessibility tree.

For your own app, [review and approve one UI state](start.md#run-the-first-review-loop).
