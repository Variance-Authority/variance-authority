# Why did this image change when nobody changed it?

A screenshot test fails. The image on a product card is blue, and yesterday it was red. Nobody touched it. We looked at the same failure with [Playwright's trace viewer](https://playwright.dev/docs/trace-viewer) and with [Variance Authority](../README.md). variance said which component had the problem. The trace said why, which variance could not.

## The target: a URL that is not stable

Our [example](https://github.com/Variance-Authority/variance-authority/tree/main/examples/dynamic-route-flake) has a product card with a price and an image. The pull request changes the price. The image comes from `/dynamic-image.svg`, and the server returns different bytes each time: one read gives a red picture, the next gives a blue one.

You have met this in other forms: an avatar service, a map tile, an advert, a chart drawn from live data. Two things changed in the screenshot. One is the work under review, and one is noise. A picture alone does not say which is which.

## What variance reports

variance [connects changed pixels to components](../attribution.md), and compares repeated captures of the same version with each other. It reported two things:

- The price changed, and the component is `PriceTag`, at line 1 of `price-tag.tsx`. That is the edit.
- Two captures of the *same* version differ, inside `DynamicImage`.

The second is the useful one. If a version differs from itself, the pull request is not to blame. A reviewer can stop there and approve the price.

A person who has to fix it can't. variance looked for a cause in what it observes, which is components, their styles and their positions, and found none. It reported that no component is responsible. `DynamicImage` had rendered the same markup both times, with the same URL. Everything that differed was inside the response, and variance does not look there.

## What the trace holds

A Playwright trace records a test as it runs: each action, a snapshot of the page before and after it, the console, the network and the source. You open it afterwards and move through the test on a timeline.

We recorded a trace of each load and compared the network entries. Both contain a request for the same URL. Each response body is stored in the trace under a name made from its contents, and the two names are different. Open the two files and the cause is visible as text:

```text
first load    /dynamic-image.svg    fill="#cf222e"
second load   /dynamic-image.svg    fill="#0969da"
```

Same URL, different bytes. That is the whole diagnosis. The repair follows from it: intercept that route in the test and return a fixed image.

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
  Note over S: the trace sees two bodies from one URL
```

## The order of the questions

We had to know to look at the network. This trace was small, because the page makes hardly any requests. On a real page there are hundreds, and the trace presents them all equally. It records everything and draws no conclusion, which is what you want from a recording, and it means that somebody has to bring the question.

That is how the two fit. "This version differs from itself, inside `DynamicImage`" is a question. "What did `DynamicImage` load, and was it the same both times?" takes a minute with a trace open, and could take an afternoon without either.

They also look at different quantities. A trace is about one test run, in full detail. variance compares two versions, or several runs of one, and keeps less about each. To see a flake you need at least two runs. To explain it you need detail about one of them.

## What the trace viewer does better

- **It contains the cause far more often.** Network bodies, console errors, timing and the state of the DOM at each step are where explanations are found.
- **It shows the moment before.** You can move back to the step where things were still right.
- **It is already there.** If you use Playwright, it's one setting. The usual advice is to record on the first retry, so it costs almost nothing when tests pass.
- **It works for any failure**, not only visual ones.

If you can have only one of them, take the trace.

variance helps earlier, when the question is whether this pull request did it. [Our page on flakiness](../flakiness.md) describes how it separates a version that differs from itself from one that really changed. Seeing inside responses is a gap this example showed us, and we have left it in this post as it is.

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB.

- The example in our repository, with variance 0.39.0, built from source. Its four tests pass, and they assert the report described here.
- The traces came from a short Playwright 1.64.1 script that loads the same card twice with tracing on. We read the trace files directly, and did not time anybody using the viewer.
- The example is made on purpose. The server alternates between two pictures so that the failure appears every time. A real flake is less polite.
