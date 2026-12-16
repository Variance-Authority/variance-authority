# Why did this image change when nobody changed it?

A screenshot test fails. The image on a product card is red, and in the approved screenshot it was blue. Nobody touched it. We built a small page that fails like this every time. We gave it to [Variance Authority](../README.md) (`variance` from here on), and recorded [Playwright traces](https://playwright.dev/docs/trace-viewer) of a plain HTML copy of it. variance said where two captures of the same code differed. The traces held the reason, which variance could not see.

## The target: a URL that is not stable

Our [example](https://github.com/Variance-Authority/variance-authority/tree/main/examples/dynamic-route-flake) has a product card with a price and an image. The pull request changes the colour of the price. The image comes from `/dynamic-image.svg`, and the response alternates: one read gives a red picture, the next gives a blue one.

Real pages do this with an avatar service, a map tile, an advert, or a chart drawn from live data. Two things changed in the screenshot. One is the work under review, and one is noise. A picture alone does not say which is which.

## What variance reports

variance [connects changed pixels to components](../attribution.md), and compares repeated captures of the same version with each other. It reported two things:

- The price looks different, and the component is `PriceTag`, at line 1 of `price-tag.tsx`. That is the edit.
- Two captures of the *same* version differ, inside `DynamicImage`. As the cause it says that "no component is responsible".

The second tells a reviewer that this difference appears without any edit between the captures. It does not settle who is to blame. In our example the version captured twice was the pull request's own, and a pull request can introduce a flake. To clear it, capture the base version twice as well, and see whether the base also differs from itself.

For the person who has to fix it, variance had no more to say. It looked for a cause in what it observes, which is components, their styles and their positions, and found none. `DynamicImage` had rendered the same markup both times, with the same URL. Everything that differed was inside the response, and variance does not look there.

## What the trace holds

A Playwright trace records a test as it runs: each action, a snapshot of the page before and after it, the console, the network and the source. You open it afterwards and go through the test on a timeline.

We recorded one trace for each of two loads. These are loads of the HTML copy, with the same image URL and the same two colours, not of the React page that variance captured:

```js
await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
// load the card, take the screenshot
await context.tracing.stop({ path: 'first.zip' });
```

Then we compared the network entries. Both traces contain a request for the same URL. Each response body is stored in the trace under a name made from its contents, and the two names are different. Opening the two bodies shows why:

```text
first load    /dynamic-image.svg    fill="#cf222e"
second load   /dynamic-image.svg    fill="#0969da"
```

In the viewer, the same comparison is the *Network* tab of each trace, side by side. Once you know that the response varies, the test can answer the request itself. We did not run this fix:

```js
await page.route('**/dynamic-image.svg', (route) =>
  route.fulfill({ path: 'test/fixed-image.svg', contentType: 'image/svg+xml' }),
);
```

```mermaid
sequenceDiagram
  accTitle: The same request returns different bytes, and each tool sees one part of it
  participant C as DynamicImage
  participant S as image server
  C->>S: GET /dynamic-image.svg
  S-->>C: red picture
  C->>S: GET /dynamic-image.svg
  S-->>C: blue picture
  Note over C: variance sees two pictures from one component
  Note over S: the traces hold two bodies from one URL
```

## Two traces, and a question to ask them

Two practical points come out of this.

**You need two traces.** One trace shows a page that loaded a blue picture, and nothing in it is wrong. The setting `trace: 'on-first-retry'` records only the retry, so for a flake like this one it gives you half of the comparison. While you are looking for the cause, record every run:

```bash
npx playwright test product-card --trace on --repeat-each 5
```

**You need to know where to look.** Our page makes one request, so there was nothing to search. A real page makes many, and the trace lists them all without an opinion. There, "the captures differ inside `DynamicImage`" should help: open the component, read the URL it puts in `src`, and filter the Network tab by it. On our page it saved nothing.

## What the trace viewer does better

- **It records more kinds of cause.** Network bodies, console errors, timing, and the DOM at each step. variance observes none of the first three.
- **It shows the moment before.** You can go back to the step where things were still right.
- **You already have it** if you use Playwright. It is one setting.
- **It works for any failure**, not only visual ones.

If you can have only one of them, take the trace.

variance is meant for the question before that: which of the differences come from the edit, and which appear without one. Here it answered half, as described above. [Our page on flakiness](../flakiness.md) describes how it separates a version that differs from itself from one that really changed. Reading the responses is something it can't do today.

## How this was run

Run on 16 December 2026.

- The example in our repository, with variance 0.39.0, built from source. Its four tests pass, and they assert the report described here.
- The traces came from a separate Playwright 1.64.1 script. It is not in the repository. It loads a plain HTML copy of the card twice, and answers the image request itself, first with red and then with blue.
- We read the trace files directly and did not time anybody using the viewer. We did not capture the base version twice, and did not run the `--repeat-each` command on this example.
