# Why did this image change when nobody changed it?

A screenshot test fails. The image on a product card is red, and in the approved screenshot it was blue. Nobody touched it. We built a small page whose image alternates between two colours, so its screenshot test fails on some runs and passes on others. We gave it to [Variance Authority](../README.md), which connects changed pixels to the components that drew them, and gave a plain HTML copy of it to [Playwright](https://playwright.dev), whose [trace viewer](https://playwright.dev/docs/trace-viewer) shows what a test did. Variance Authority said where two captures of the same code differed and, once we asked it to read responses, that the bytes behind one URL had changed. Only the traces could show what the bytes were. If this happens to you, record a trace of a failed run and of a passing one, and compare the response for that image.

## The target: a URL that is not stable

Our [example](https://github.com/Variance-Authority/variance-authority/tree/main/examples/dynamic-route-flake) has a product card with a price and an image. The pull request changes the colour of the price. The image comes from `/dynamic-image.svg`, and the response alternates: one read gives a red picture, the next gives a blue one.

Real pages do this with an avatar service, a map tile, an advert, or a chart drawn from live data. Two things changed in the screenshot. One is the work under review, and one is noise. A picture alone does not say which is which.

## What Variance Authority reports

Variance Authority [connects changed pixels to components](../attribution.md), and compares repeated captures of the same version with each other. It reported two things:

- The price looks different, and the component is `PriceTag`, at line 1 of `price-tag.tsx`. That is the edit.
- Two captures of the *same* version differ, inside `DynamicImage`. As the cause it says that "no component is responsible": it found where the pixels differ, and no change in a component that explains it.

The second tells a reviewer that this difference appears without any edit between the captures. It does not settle who is to blame. In our example the version captured twice was the pull request's own, and a pull request can introduce a flake. To rule out the pull request, capture the base version twice as well, and see whether the base also differs from itself.

That does not help the person who has to fix it. The report looks for a cause in components, their styles and their positions, and finds none. `DynamicImage` had rendered the same markup both times, with the same URL. Everything that differed was inside the response.

Variance Authority can also [hash what the server sent](../stabilization.md#the-wire-which-reads-what-the-page-cannot). Its collectors for Storybook and for routes do that by default. Our example is built by hand and does not, so we turned it on and ran it again:

```text
red capture     /dynamic-image.svg    v1:851c9902…
blue capture    /dynamic-image.svg    v1:e0b4fd12…
```

Now there is a cause: one URL, two sets of bytes. The report does not show it: the hashes come from a separate reading of the network, and you have to compare them yourself. A hash also says only that the bytes differ. It does not say that one is red.

## What the trace holds

A Playwright trace records a test as it runs: each action, a snapshot of the page before and after it, the console, the network and the source. You open it afterwards and go through the test on a timeline.

We wrote a screenshot test for the HTML copy, which has the same image URL and the same two colours, and ran it five times with a trace of each run:

```bash
npx playwright test product-card --trace on --repeat-each 5
```

Two runs failed and three passed. Then we compared the network entries of a failed run and a passed one. Both traces contain a request for the same URL. Each response body is stored in the trace under a name made from its contents, and the two names are different. Opening the two bodies shows why:

```text
failed run    /dynamic-image.svg    fill="#cf222e"
passed run    /dynamic-image.svg    fill="#0969da"
```

```mermaid
sequenceDiagram
  accTitle: The same request returns different bytes, and each tool keeps a different part of it
  participant C as DynamicImage
  participant S as image server
  C->>S: GET /dynamic-image.svg
  S-->>C: red picture
  C->>S: GET /dynamic-image.svg
  S-->>C: blue picture
  Note over C: Variance Authority names the component and keeps two hashes
  Note over S: the traces keep both bodies
```

In the viewer, the same comparison is the *Network* tab of each trace, side by side.

## Make the image stable

Once you know that the response varies, the test can answer the request itself. With this in the test, all five runs passed:

```js
await page.route('**/dynamic-image.svg', (route) =>
  route.fulfill({ path: 'test/fixed-image.svg', contentType: 'image/svg+xml' }),
);
```

## Two traces, and a question to ask them

Two practical points come out of this.

**Keep a trace of a failed run and of a passing one.** The trace of a passing run shows a page that loaded a blue picture, and nothing in it is wrong. The setting `trace: 'on-first-retry'` records only the retry. We tried it with one retry: each time the test was flaky, it failed, passed on the retry, and left us a trace of the run that passed. The half we needed was gone. `retain-on-failure` does the reverse: it kept our two failed runs and dropped the rest. That is better, because a failed run holds the red picture. While you are looking for the cause, record every run, as in the command above.

**You need to know where to look.** Our page makes one request, so there was nothing to search. A real page makes many, and the trace lists them all without an opinion. There, "the captures differ inside `DynamicImage`" should help: open the component, read the URL it puts in `src`, and filter the Network tab by it. On our page it saved nothing.

## What the trace viewer does better

- **It keeps the evidence.** Network bodies, console errors, timing, and the DOM at each step are in one file. For the image, Variance Authority gave us a hash, and the trace gave us the file.
- **It shows the moment before.** You can go back to the step where things were still right.
- **You already have it** if you use Playwright. It is one setting.
- **It works for any failure**, not only visual ones.

If you can have only one of them, take the trace.

Variance Authority is meant for the question before that: which of the differences come from the edit, and which appear without one. Here it showed that the image differs without an edit, and not whether the base version does too. [Our page on flakiness](../flakiness.md) describes how it separates a version that differs from itself from one that really changed.

## How this was run

Run on 16 December 2026.

- The example in our repository, with Variance Authority 0.39.0, built from source. Its four tests pass, and they assert the report described here. For the hashes we added `observeNetwork` to a copy of the test and served the image from a local server. That copy is not in the repository.
- The traces came from a separate Playwright Test project, version 1.64.1, that is not in the repository. A local server sends a plain HTML copy of the card, and alternates the two images.
- We read the trace files directly and did not time anybody using the viewer. We did not capture the base version twice, and did not run the React page under Playwright Test.
