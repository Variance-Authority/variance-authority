<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/route-collector

> Turn pages your application already serves into Variance Authority subjects.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

## What this is for

You already run a server that renders your pages. This package points a browser
at URLs you name, reads a subtree of each page, and hands the result to
`@variance-authority/cli` to compare against the image you approved last time.
When something changed, the report names the component that drew it and the
`file:line` it was written at.

A **subject** is one named UI state you asked for and can ask for again — here,
one route at one viewport, under an id you choose. A **collector** is a module
you write that gives the CLI the subjects that exist and how to open them; this
package builds one from a list of routes, a sitemap, or a directory of built
HTML.

It navigates the URLs you give it and nothing else. It does not crawl links, it
does not start your application, and it has no cookie, header, or storage-state
login support — for a route that only exists after a login, use
`@variance-authority/playwright-test` and keep the login in the Playwright test
that already performs it.

There is no router or framework configuration to write. The collector sees your
pages the way a browser does, over HTTP, so whatever produced them has already
finished its job by the time this runs.

## Requirements

- **Node 22 or newer.** Every `@variance-authority/*` package is ESM-only.
- **A Chromium binary from Playwright.** `profile: "chromium"` is what resolves
  layout, computed style and pixels; `jsdom` cannot produce an image, so a route
  run needs Chromium.
- **A running application, or a built directory.** The URLs in your collector
  must resolve from the machine that runs the comparison, not only from your
  laptop.

Any page can be compared. On a page React, Vue or Angular rendered, the
review also names the components behind a difference. The package imports none of
them: it reads what each one leaves on the page.

| Framework | Status |
| --- | --- |
| React 19, 18.3 | Exercised by this package's own suite |
| React 17 | Read by the same path — same expando, same work tags — and not exercised |
| React 16 | Read through the older `__reactInternalInstance$` expando, and not exercised |
| Vue 3.5 | Exercised by this package's own suite, in development and production builds |
| Vue 3.0–3.4 | Not exercised |
| Angular 22 | Exercised by this repository's Angular case, in development and production builds |
| Angular 20, 21 | Read by the same path, and not exercised by a suite |

[`@variance-authority/vue`](https://variance-authority.dev/reference/packages/vue)
and [`@variance-authority/angular`](https://variance-authority.dev/reference/packages/angular)
list what each build gives you. An Angular production build keeps no component
names: its page is collected in full with an `angular-names-absent` warning, and
the Angular page gives the one setting that changes it. On a page no framework
rendered, collection continues with no component names; set `wiring: false` to
skip the wait for one.

## Put one route through review

### 1. Install

```bash
npm install --save-dev @variance-authority/cli @variance-authority/route-collector
npx playwright install chromium
```

The second command is there because Playwright's browser binaries do not arrive
with an `npm install`.

### 2. Start the application

Run the same server whose redirects, assets, and runtime behavior you want to
observe — `npm run dev`, `npm start`, whatever you already use. Leave it
running; nothing below starts or stops it.

### 3. Write the collector module

```js
// variance/routes.mjs
import { routeCollector } from '@variance-authority/route-collector';

export default routeCollector({
  routes: {
    'checkout/empty': 'http://localhost:3000/checkout',
    'checkout/one-item': 'http://localhost:3000/checkout?items=1',
  },
  roots: ['#app'],
  ready: { 'checkout/one-item': '[data-testid="cart-ready"]' },
  source: { dirs: ['src'] },
});
```

`roots` is an ordered list of CSS selectors, and the first one that matches is
the subject. The default is `['body']`, meaning the whole page is under review.
A tighter root keeps shared navigation or application chrome out of every route,
so an edit to the header does not change forty routes at once. If none of the
selectors matches, the route is a collection failure rather than an empty
capture.

`source.dirs` is what turns a component name into a `file:line`. It is optional;
a path that matches no files is refused by name rather than producing a report
where every component resolves to nothing. A production build shortens component
names, so the report lists a name such as `ne` where your source has `CheckoutPage`, and `ne`
has no declaration to find. [Keep the names in the
build](https://variance-authority.dev/docs/framework-reference#in-a-minified-production-build).

### 4. Write the run config

```json
// variance.config.json
{
  "project": "checkout-ui",
  "profile": "chromium",
  "viewport": { "width": 1280, "height": 800 },
  "retention": "durable",
  "subjects": {
    "kind": "list",
    "ids": ["checkout/empty", "checkout/one-item"],
    "collector": "variance/routes.mjs"
  },
  "baselines": { "kind": "directory", "root": ".variance/baselines" },
  "fonts": [],
  "report": ".variance/report.json"
}
```

`profile` is not a browser name — it is what the collector is able to observe.
The engine is a separate optional `browser` key (`chromium`, `firefox` or
`webkit`, defaulting to `chromium`). With `retention: "durable"` a route
stays `new` until you approve its candidate.

An id planned by the config with no matching route is reported as a collection
failure; it is never silently dropped. A route present only in the collector is
never planned. Adding or removing coverage is then a configuration change
somebody reviews.

### 5. Check the machine, then run

```bash
npm exec -- variance doctor --config variance.config.json
npm exec -- variance run --config variance.config.json
```

`npm exec` runs the locally installed CLI. `doctor` checks the browser and
fonts. With both routes observed and no baselines, expect `2 new`. The
[gate](https://variance-authority.dev/docs/gates#the-gate) can return `0`
before you approve anything.

### 6. Look at the candidates

Write the report as HTML beside its JSON source, so its relative image links
still work, and open it:

```bash
npm exec -- variance report --config variance.config.json --format html > .variance/report.html
```

Open `.variance/report.html`. Check both routes for the intended contents,
viewport and readiness. If one is wrong, fix it and review the replacement.
A reporting job can use `--exit-zero-on-changes` to allow changes while
still detecting incomplete observations and operational failures.

### 7. Approve what you meant

If both routes are correct, approve their ids from the same report.

```bash
npm exec -- variance accept --config variance.config.json checkout/empty checkout/one-item
npm exec -- variance run --config variance.config.json
```

Check for `[accepted]` beside each id and then `2 unchanged`. If either
candidate was refused, read the reason before you retry.

The full signature:

```
variance accept  [--config <path>] <subject>... | --all [--include-changed] | --shape <fingerprint>[,...] [--by <name>] [--message-file <path> [--message <text>]]
```

`--shape` selects subjects whose entire recorded change matches the named
fingerprints. [Selection and approval checks](https://variance-authority.dev/docs/ignores#accepting-a-shape-instead-of-silencing-it)
are separate. Reserve `--all` for a report you reviewed in full.

The approved images are now under `.variance/baselines`, where the next run
reads them. [Choose who keeps the
baselines](https://variance-authority.dev/start/routes#choose-who-keeps-the-baselines),
git or your CI cache, before you run this in CI.

### What you get

`.variance/report.json`, abridged — one route whose padding changed:

```json
{
  "runVersion": 1,
  "identity": {
    "renderer": "playwright-chromium@1.49.0",
    "engine": "chromium@131",
    "platform": "linux-x64",
    "deviceScaleFactor": 1,
    "fonts": ["Inter"]
  },
  "retention": "durable",
  "observations": [
    {
      "subject": "checkout/one-item",
      "verdict": "changed",
      "because": "12 pixels differ inside the label",
      "changedPixels": 12,
      "regions": [
        {
          "x": 4,
          "y": 8,
          "width": 60,
          "height": 18,
          "pixels": 12,
          "component": "CartSummary",
          "where": "main → list item 2 of 3",
          "file": "src/checkout/CartSummary.tsx:42",
          "cause": true,
          "fingerprint": "b5c1f0a2"
        }
      ]
    },
    { "subject": "checkout/empty", "verdict": "unchanged" }
  ],
  "notObserved": []
}
```

`identity` records the environment that painted the image. The comparison
can name differences between painters. `cause: true` marks the region the semantic tier named
as a root of the change rather than something the change pushed around.
`notObserved` lists subjects the run did not observe, with why — absent is not
empty, because silence about a subject cannot support the sentence "nothing
needs review".

## Sitemap and directory route sources

Use exactly one of `routes`, `sitemap`, or `directory`.

When a sitemap or built directory is already the canonical inventory, let the
collector plan the subjects and set `subjects.kind` to `collector` in your
otherwise complete `variance.config.json`:

```js
// variance/routes.mjs
import { routeCollector } from '@variance-authority/route-collector';

export default routeCollector({
  sitemap: 'http://localhost:3000/sitemap.xml',
  roots: ['main'],
  source: { dirs: ['src'] },
});
```

```json
// a fragment of variance.config.json — every other key stays as it is
{
  "subjects": {
    "kind": "collector",
    "collector": "variance/routes.mjs"
  }
}
```

Discovered ids come from the URL path with leading and trailing slashes trimmed,
and a sitemap listing two URLs whose paths collide is refused rather than
resolved. Each page is visited on the server the sitemap came from, keeping the
entry's path and query, so a local build whose sitemap names production is still
the build photographed. For static output, replace `sitemap` with
`directory: './build'`; the collector serves it locally and creates one subject
per `.html` file. Ids drop
the extension and `index.html` resolves to its directory, so `cart/empty.html` is
the subject `cart/empty` and `about/index.html` is `about` — the name you type
back at `--subjects` and `variance accept`. The root `index.html` has no
directory above it to be named after, so its id is `/`. Two files that would
answer to one id — `cart/empty.html` beside `cart/empty/index.html` — are
refused by name rather than resolved.

A page dropped from the sitemap or the build stops being watched with no config
diff to approve. The run still reports it by id — the baseline store keeps an
approved image the plan did not contain — but you learn about it from a run
rather than from a review. Keep the explicit `routes` form where removing a
subject should be something somebody signs off. A sitemap index is not followed:
its own `<loc>` values are treated as pages, and links on pages are never
crawled.

## Leave a page out

A sitemap lists every page a site publishes, and not every page is one you
review as pixels: a long article, a changelog, a generated reference. Such a
page changes on every prose edit and can be tens of thousands of pixels tall.
Mark it on the page itself, with the reason as the value:

```html
<article data-variance-exclude="a markdown document: its change is reviewed as text">
```

The attribute can sit on any element of the document, inside the roots or not,
and it applies to the whole page. Put it in the component that renders the kind
of page — the layout every article uses — and a page added later leaves the run
with no edit to the collector. The collector navigates, waits for `ready`, sees
the attribute, and reads and photographs nothing. The run lists the page as
`excluded`, with the reason the page gave, beside the subjects the plan left
out; an excluded page never sends a run to review. A page that drops the
attribute is photographed on the next run.

## Observe responsive layouts

Use `widths` when each route must be evaluated at more than one breakpoint:

```js
// variance/routes.mjs
import { routeCollector } from '@variance-authority/route-collector';

export default routeCollector({
  routes: { home: 'http://localhost:3000/' },
  widths: [375, 1280],
  roots: ['main'],
});
```

Each width becomes its own subject — `home@375` and `home@1280` — with its own
navigation, baseline, and verdict. The page is navigated at the requested width
so code that reads `matchMedia` during mount makes the correct decision. The
height stays the run's; only the width changes. The suffix is part of the id, so
`--subjects 'home@375'` selects exactly one and an `ignore` rule globbing
`home*` still matches both.

## Options

A **band** in the table below is the kind of difference a report names, ordered
loudest first: `a11y`, `geometry`, `token`, `content`, `texture`.

| Option | Use it when | Default and boundary |
| --- | --- | --- |
| `routes` | The config should explicitly name every subject. | Mutually exclusive with `sitemap` and `directory`. |
| `sitemap` | The deployed application already publishes the route inventory. | Requires `subjects.kind: "collector"`; sitemap indexes are not followed. |
| `directory` | A static build is the application under test. | Requires `subjects.kind: "collector"`; serves `.html` files locally. |
| `widths` | Routes must be mounted independently at several breakpoints. | The run's configured viewport width. Height remains the run's height. |
| `isMobile` | The routes should be laid out as on a phone, obeying their viewport meta tag. | `false`. The size and density are still the run's viewport. |
| `hasTouch` | The routes should have a touch screen, so `(pointer: coarse)` matches. | `false`. |
| `roots` | Only a subtree is the subject. | `['body']`, meaning the whole page. |
| `ready` | A route finishes after ordinary page load. | No additional selector wait. Keyed by route id; a widened id (`home@375`) wins over the route it came from. |
| `source` | Reports should resolve components to `file:line`. | Omitted; component names can remain without source locations. |
| `readyTimeoutMs` | A declared readiness marker legitimately needs longer. | `10000`. A timeout is reported, never replaced by a fallback capture. |
| `loading` | A route's *fallback* is the state you intend to review. | Omitted. Id globs, matched against the subject id. |
| `suspenseTimeoutMs` | A route legitimately needs longer than five seconds to arrive. | `5000`. `0` skips the wait and keeps the reading. |
| `headless` | You need to watch collection while debugging. | `true`. |
| `network` | Asset bytes at stable URLs must affect render identity. | `true`. |
| `portable` | The pixels will be made on a machine with no route to your asset origin. | `false`. Requires `network`; a resource that cannot be closed fails its route and names itself. |
| `hashAssets` | Your asset URLs already include their own content hash. | `true`. Read only while `network` is on; GIF freezing, blanking and `portable` retention stay. |
| `wiring` | This route is not React. Props, hooks and context are read from React only; a Vue or Angular route still names its components. | `true`. A band of its own; turning it off changes no stored digest. |
| `holdings` | Application values behind the nodes are evidence you want recorded. | `false`. Changes the structure digest — an inert wrapper survives the collapse — so both sides of a comparison must be read the same way. |
| `stabilize` | The application has its own determinism strategy, or a route should be read hovered, focused, animated or at the real time. | The standard collection recipe, which also takes the pointer off the page, releases focus, asks for reduced motion and fixes `Date`; `[]` records an untouched page. A list replaces the recipe: start from the exported `DEFAULT_STABILIZE` and filter out what you want read, as in `DEFAULT_STABILIZE.filter((id) => id !== 'freeze-clock')`. |
| `now` | Your pages print a date and you want one other than the default. | `2024-06-15T12:00:00.000Z`. An ISO 8601 instant with its zone; anything else is refused when the collector is created. |
| `tests` | The next run should photograph only the pages an edit reached. | `false`. Requires a build with `testSelectionProbes()`; see [photographing only the pages an edit reached](#photographing-only-the-pages-an-edit-reached). |

## Readiness and loading

Before each route is read, the collector waits for React to hydrate it, when
React has not already. A server-rendered route is on screen before React has committed it, and the
component behind a node can only be read after that commit. So the collector
reads React's own record of each root on, above or under the selected roots,
the `Document` included, and waits until every one has committed: while React
has work it can do or effects to run, and, while it is stuck on a promise or
no root is there yet, for as long as anything the page requested is still
arriving. On a page React has not loaded on, only a script still arriving
counts, because only a script brings a renderer, so a long poll on a page
React does not render holds nothing. No clock ends the wait. A route
React stops hydrating with nothing left arriving is refused at once, as a route
still showing a Suspense fallback is: an effect that runs after
hydration can paint a different image, so the same route would record one image
on a slow run and another on a fast one. A route where no React root is found
is collected with a `react-root-absent` warning, and a changed region on it
names no component for that reason; on a route React never loaded on, the
warning says so. A route whose markup changed after its hydration commit
carries a `hydration-changed-markup` warning that quotes the markup at that
commit and the client's, and names the components that committed after
hydrating. With `wiring: false` the collector waits for no framework to start,
and gives none of these warnings.

A route Vue renders is waited for while a script is still arriving, until Vue
has mounted it, and carries no `react-root-absent` warning. An Angular
application is waited for until it has rendered its root component and no script
it asked for is still arriving. Once one framework has mounted the route, a
script that could bring another is not waited for: a page that mounts React and
imports an Angular application afterwards can be read before that application
starts.

Then it waits for every React Suspense boundary and every Vue `<Suspense>`
under the selected roots to resolve real content rather than still be showing a
fallback. This runs before stabilization, because content that arrives late
brings its own images and fonts.

Neither `ready` nor the network covers this: a suspended component renders no
markup for a selector to attach to, and an arrived network response is not the
same event as a committed render. A route still showing a fallback when
`suspenseTimeoutMs` runs out is reported as not collected, naming the open
boundaries and the components that wrote them.

An Angular page is held the same way, on its `@defer` blocks: one that loads by
itself is waited for within `suspenseTimeoutMs`, and refused by name when it has
not finished. A block that waits for the visitor holds nothing. A production
build does not say which blocks are loading, so give such a route a `ready`
selector.

When the fallback is the state you want to review, say so:

```js
// variance/routes.mjs
import { routeCollector } from '@variance-authority/route-collector';

export default routeCollector({
  routes: { 'checkout/pending': 'http://localhost:3000/checkout?state=pending' },
  roots: ['#app'],
  loading: ['checkout/pending'],
});
```

A route listed in `loading` skips the Suspense wait entirely. The check runs both
ways: a route declared this way that turns out to settle is refused too, because
what gets recorded would otherwise depend on how fast the machine is.

## Photographing only the pages an edit reached

A page depends on two things a URL does not show: the code that rendered it, on
the server as well as in the browser, and the content it displayed. With
`tests`, a run records both for every page, so a later run against a diff
photographs the pages that ran a changed line or showed a changed file, and
skips the rest.

What a page ran comes from probes in your build. Install
`@variance-authority/sense` as a devDependency and add `testSelectionProbes()`
to the client build. For code that renders on the server, add it to the server
build too, with `journeys: true` and the name the server reports under, and
serve each request inside `collectJourneys()` from
`@variance-authority/sense/journey`:

```ts
// worker.ts — the server the recorded run photographs
import { collectJourneys } from '@variance-authority/sense/journey';
import handler from './handler';

const journeys = collectJourneys();

export default {
  fetch: (request: Request) => journeys.enter(request.headers.get('cookie') ?? undefined, () => handler(request)),
};
```

Start that server with `VARIANCE_AUTHORITY_JOURNEYS=1` and
`VARIANCE_AUTHORITY_HEAD=site`, and name the same head in the collector. Each
page is read under a journey of its own, carried to the server as a cookie on
the document and on every request the page makes after it, so what the server
rendered for one page is never charged to another. Unset, `collectJourneys()`
installs nothing and `enter` returns what its body returns, so the wrapper
ships to production unchanged. The example closes the journey when the
handler's response arrives. A server that streams its render is still rendering
while the body is read, so keep the journey open until the body has been written
out.

Serve the recorded build with prerendering and every page cache off. A page a
cache answered ran none of the code that made it, so the record would show it
running nothing, and a change to that code would skip it.

What a page showed and no code names — a document read at build time, a string
imported with `?raw` — the element that shows it says, with
[`@variance-authority/reads`](https://variance-authority.dev/reference/packages/reads):

```tsx
<article {...reads(document.path)}>{document.body}</article>
```

Then declare the suite in the root `variance.config.json`, and name it in the
collector:

```json
{
  "suites": {
    "site": { "kind": "e2e", "relations": false, "before": ["app/globals.css", "vite.config.ts"] }
  }
}
```

```js
// variance/routes.mjs
export default routeCollector({
  sitemap: 'http://localhost:8787/sitemap.xml',
  tests: { suite: 'site', heads: ['site'] },
});
```

Record one run against the probed build, and from then on narrow each run by
its diff:

```bash
npm exec -- variance run --config variance.config.json --since origin/main --suite site
```

A changed line selects the pages that ran it. A changed file a page named
selects that page. A change to a file in `before` runs every page: list there
what every page rests on without any page running it, such as a global
stylesheet, the build config and the lockfile. `"relations": false` keeps a
changed file the record never measured from widening the run, so a file left
out of `before` is named in the run's warnings and selects nothing.

`tests` accepts `true` or an options object. `suite` names the suite this run
records; it is required once the root config declares several. `heads` names every
server that reports, and a named head that reported nothing marks the whole run
incomplete, so a server that was not watched cannot pass for one that ran
nothing. `root`, `cacheRoot`, `coverageFile`, `mode`, `preconditions` and `commit` mean
what they mean on the `tests` option of
[`@variance-authority/storybook-collector`](https://variance-authority.dev/reference/packages/storybook-collector).

## Sitemap helpers

The package also exports the pure functions discovery uses to read sitemap XML.
They fetch nothing and crawl nothing:

- `locationsIn(xml)` returns `<loc>` values in document order;
- `routesFrom(xml)` turns those locations into the route map and refuses path
  collisions;
- `subjectIdFor(url)` derives the stable path-based subject id.

Use them to preview or validate a sitemap plan before constructing the
collector. This is an excerpt — `xml` is the body of a sitemap you fetched
yourself:

```js
// preview-sitemap.mjs
import { locationsIn, routesFrom } from '@variance-authority/route-collector';

const xml = await fetch('http://localhost:3000/sitemap.xml').then((response) => response.text());
console.log(locationsIn(xml));
console.log(routesFrom(xml));
```

## When integration fails

- **The server does not answer:** when nothing listens at the address the
  routes are on, `variance run` prints `nothing is listening at <origin>` and
  exits `2`. Start the application before the run and verify the exact URLs from
  the machine running CI. When the server stops while the run is reading
  routes, the run records each route it could not read as failed and exits `1`.
- **The server answers with an error:** a route answered with a status of 400 or
  above is never captured. The run records it as failed, with the status and the
  address, and exits `1`. To review your own not-found page, list an address
  that shows it with status 200.
- **A subject is missing:** for `kind: "list"`, match every config id to a key in
  `routes`. For discovery, inspect the sitemap or built `.html` files that are
  the actual inventory.
- **A page times out:** verify its `ready` selector and increase
  `readyTimeoutMs` only when the page genuinely needs more time.
- **A route is refused as still waiting:** the named Suspense boundary never
  resolved. Fix what it awaits, or add the route to `loading` if the fallback is
  what you intend to review.
- **Every route changes with shared chrome:** tighten `roots`; `body` explicitly
  includes headers, navigation, and overlays.
- **A page is refused as too large to photograph:** a subject longer than 16,384
  device pixels on either side is never captured and never clipped; the run
  records it as failed, with its size, and exits `1`. Bound it with tighter `roots`, or
  [leave the page out](#leave-a-page-out).
- **Component names have no source lines:** configure `source.dirs` and preserve
  component names in the production bundle. That resolves a name to where the
  component is *declared* — one line however many times the component renders.
  `source.dirs` does not read `.vue` files: a development build of Vue names the
  file itself, and a production build names none.
- **Elements report their component's declaration rather than their own line:**
  a route served by `vite dev`, `next dev`, or any other development server
  reports exact lines with no build change. A production build, or React 18
  compiled to classic `createElement` calls with no `__source`, has nothing to
  read. This does not affect collection or comparison. If the report must
  distinguish the exact element instance, make that build emit automatic
  development JSX and add the `@variance-authority/jsx-source` plugin.
- **A login redirect is captured:** authenticated routes are outside this
  package's contract; use `@variance-authority/playwright-test` with a
  Playwright test that performs the login instead.
- **A route keeps changing on content nobody wrote** — a clock, a build id, a
  third-party embed: exclude it by selector with an `ignore` rule in the config.
  An ignore is not a tolerance; it names one place, the reason is required, and a
  subject that went green because a rule absorbed the difference is reported as
  `ignored` rather than `unchanged`.

## Boundaries

Routes navigate once per subject. Storybook can switch many subjects over one
preview navigation, so use `@variance-authority/storybook-collector` when the
source is Storybook. If navigation and readiness already live in a Playwright
test, use `@variance-authority/playwright-test` and let the test body remain
the collector.

---

**[@variance-authority/route-collector](https://variance-authority.dev/reference/packages/route-collector)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/route-collector) · MIT
