# Put one served route through review

Capture one route from a running application, inspect the image and approve
it as the baseline. Run the same comparison again to verify that the route
returns `unchanged`. Then [run it in CI](#run-it-in-ci), where a pull request
shows a reviewer the change and lets them accept it.

Use the [route collector](../packages/route-collector/README.md) for a URL
the browser can load directly. If a test already handles login or navigation,
[observe the state in Playwright](start-playwright.md). For a single static
page, [try a local comparison](tutorial-ui-evidence.md).

Each **subject** is one named state, here a route at one viewport. If you
already have its CLI report, [review the candidate](#run-the-first-review-loop)
before running another comparison.

## Before you collect

Use Node.js 22.15 or newer. Start the application and check that you can
open the route on the machine that will run the comparison. Keep it running.
Install the CLI and route collector in your project, then install Chromium.

```bash
npm install --save-dev @variance-authority/cli @variance-authority/route-collector
npx playwright install chromium
```

## Name and bound the route

Save this module as `variance/routes.mjs`. Set the URL and the root selector
to match your application. Omit `source` if the application has no component
source directory.

```js
// variance/routes.mjs
import { routeCollector } from '@variance-authority/route-collector';

export default routeCollector({
  routes: { 'checkout/empty': 'http://localhost:3000/checkout' },
  roots: ['#app'],
  source: { dirs: ['src'] },
});
```

**The id is yours.** Choose one that survives a renamed route, and keep it out
of the URL's shape. The id is also the baseline's path: under the default
`baselines.path`, `checkout/empty` is written as `checkout/empty-chromium.webp`,
each `/` a directory, so the folder you review reads like your list of routes.
A site root, `/`, has no segment to name a file after, so it is
written as `index-chromium.webp`, the file a server answers `/` with, and at a
declared width as `index-1280-chromium.webp`.
Ids are also what `ignore` rules glob over, so `checkout/empty` and
`checkout/one-item` are both matched by `checkout/*`.

**`roots` is an ordered list of CSS selectors, and the first one that matches is
the subject.** It bounds what is read and compared, and it scopes the readiness
wait below — everything outside it is neither captured nor waited for. The
default is `['body']`, which is you saying the whole page is the subject. A
tighter root keeps a shared header or navigation out of every route's
comparison, so an edit to the header does not change forty routes at once. The
sitemap example further down uses `['main']` for exactly that reason; `#app`
and `main` are both selectors, and which one you want depends on what your
application puts the route's own content inside. If none of the selectors
matches, the route is a collection failure, not an empty capture.

**`source.dirs` is optional.** It lets the collector look up a component’s
declaration when the page supplies its name. Use the directories where
your components live. An empty match is an error. Where the build exposes
source locations, a report can identify the line that rendered a changed
element. See [how attribution works](attribution.md).

**A production build shortens component names.** A report on one lists a name
such as `ne` where your source has `CheckoutPage`. In Vite 8, set
`build.rolldownOptions.output.keepNames` to `true` to keep them; [Vite 7 and
below](framework-reference.md#in-a-minified-production-build) spell it
differently.

## Declare the same route in the run config

The collector defines how to open the route; the config defines what to do with
it. Create `variance.config.json`, which is the file every command below is
pointed at:

```json
{
  "project": "checkout-ui",
  "profile": "chromium",
  "viewport": { "width": 1280, "height": 800 },
  "retention": "durable",
  "subjects": {
    "kind": "list",
    "ids": ["checkout/empty"],
    "collector": "variance/routes.mjs"
  },
  "baselines": { "kind": "directory", "root": ".variance/baselines" },
  "fonts": [],
  "report": ".variance/report.json"
}
```

An id named here with no matching route in the collector is a collection
failure, and a route in the collector that this list does not name is never
planned. Nothing is inferred and nothing is defaulted where a wrong guess would
change what the run sees.

| Key | What it selects |
| --- | --- |
| `project` | Names this project in a shared history store. Required even with no history configured, because rows written under a project nobody chose cannot be re-attributed later. |
| `profile` | Not a browser name — what the collector is *able* to observe. `chromium` resolves layout, computed style and pixels; `jsdom` sees structure, ARIA and declared style only, and cannot produce an image. A route run needs `chromium`. The engine is a separate optional `browser` key, one of `chromium`, `firefox` or `webkit`, defaulting to `chromium`. |
| `viewport` | `width` and `height` are required; `deviceScaleFactor` and `colorScheme` (`light` or `dark`, default `light`) are optional. Both compare against the same baseline when you switch them. The scale factor is part of the renderer identity the baseline records, so a change reports the scale as its cause; the colour scheme, like the size, is not, and reports `changed`. |
| `timezoneId`, `locale` | The IANA timezone and BCP 47 language for each route default to `UTC` and `en-US`. If you change either, [review the affected routes](#run-the-first-review-loop) before approving each id. |
| `retention` | With `durable`, a missing baseline gives `new` until you accept the candidate. With `ephemeral`, the collector must supply both sides in one run and there is nothing to approve. |
| `subjects.kind` | Where the subject list comes from. `list` means the ids are written here; `collector` means the collector plans them (used by the sitemap and directory forms below); `storybook` reads a built Storybook index. |
| `baselines.kind` | Where approved images live: `directory` (a folder of files that you commit or your CI cache keeps), `lfs` (files you commit through the Git LFS filter), or `remote` (a store behind an endpoint and a token). Required under `durable`, and no default — the three fail in different directions. [Baseline placement](placement.md) chooses between them. |
| `fonts` | Fonts you assert the rendering machine has, each written `family/weight/style/hash`; a bare family name is refused, because two cuts of one family paint differently. The list is part of the renderer identity a baseline records, so editing it compares every subject with the font list named as the cause, and the renderer reports any family you asserted that it could not resolve. `[]` asserts nothing and is a complete config — you then have no font check, and `variance doctor` is what shows you what the machine actually resolves. |
| `report` | Where `run` writes its report, and where `report` and `accept` read it. |

### Choose who keeps the baselines

The run writes approved images under `.variance/baselines`: a `.webp` and a
`.json` for each subject, the image and the record of which renderer painted it.
The next run and CI must find them there.

On GitHub, let the CI cache keep them, so a reviewer accepts a change
[in the pull request](#run-it-in-ci) and no baseline enters git. Add `carry` to
`baselines` in the config:

```json
"baselines": { "kind": "directory", "root": ".variance/baselines", "carry": "actions-cache" }
```

and ignore the directory:

```gitignore
.variance/
```

To keep the images in git, leave `carry` out and commit them. If your repository
ignores `.variance/`, exclude its contents rather than the directory, so git still
descends into it:

```gitignore
.variance/*
!.variance/baselines/
```

A successful lookup with no baseline reports that subject as `new`. A partial
or unreadable baseline pair is a store error, not a new subject.

## Take the list from a sitemap instead

When your build already publishes the inventory, let the collector plan the
subjects rather than writing them out. Use exactly one of `routes`, `sitemap` or
`directory`:

```js
// variance/routes.mjs
import { routeCollector } from '@variance-authority/route-collector';

export default routeCollector({
  sitemap: 'http://localhost:3000/sitemap.xml',
  roots: ['main'],
  source: { dirs: ['src'] },
});
```

The subject list is then discovered, so the config names no ids. Change the
`subjects` section of the `variance.config.json` above and leave every other key
in it as it is:

```json
// a fragment of variance.config.json
{
  "subjects": {
    "kind": "collector",
    "collector": "variance/routes.mjs"
  }
}
```

Discovered ids come from the URL path with leading and trailing slashes trimmed,
and a sitemap listing two URLs whose paths collide is refused rather than
resolved. Each page is visited on the server the sitemap came from, whatever
host its entry names, so a local build whose sitemap lists your production URLs
is still the build that gets photographed.

For static output, `directory: './build'` serves the build and creates one
subject per `.html` file. Prefer a real server when you have one: a file server
answers what is on disk, and what you deploy answers with its redirects, headers
and rewrites.

A page dropped from the sitemap or the build stops being watched with no config
diff to approve. The run does report it by id — the baseline store still has an
approved image the plan did not contain — but you learn about it from a run
rather than from a review. Keep the explicit `routes` form for a suite where
removing a subject should be something somebody signs off.

A sitemap also lists pages you do not review as pixels: articles, changelogs,
generated references, which change with every prose edit and run to tens of
thousands of pixels tall. Leave such a page out from the page itself: put
`data-variance-exclude="<reason>"` on any element, inside `roots` or outside
them, and the whole page leaves the run, not only that element. Put it in the layout every article shares and each
new article is left out too. The collector still loads the page, to find the
marker, and then reads and photographs nothing. The run lists the page as
`excluded`, with that reason, and an excluded page never changes the exit code;
the [route collector's reference](../packages/route-collector/README.md#leave-a-page-out)
has the details.

Any route, listed or discovered, is refused when its subject is longer than
16,384 device pixels on either side. It is never photographed or clipped: the
run records it as failed with its size and exits `1`, so somebody decides
whether to narrow `roots` or leave the page out.

## Routes that will not hold still

Two different things go wrong here, and they fail at different points.

**Readiness** is whether the route has arrived. The collector waits for page
load, and then for every React or Vue Suspense boundary under your roots to
resolve real content rather than still be showing a fallback. Anything that finishes
later — a fetch issued after mount — needs a marker you name, or the work put
under Suspense ([content that loads late](late-content.md)):

```js
routeCollector({
  routes: { 'checkout/one-item': 'http://localhost:3000/checkout?items=1' },
  roots: ['#app'],
  ready: { 'checkout/one-item': '[data-testid="cart-ready"]' },
});
```

Keys are subject ids or globs over them. A route that declares a marker and
never attaches it times out after `readyTimeoutMs` — 10000 by default — and is
reported as a collection failure naming the selector it waited for. A root that
matches nothing fails the same way. Neither becomes an empty or unchanged
observation, and nothing falls back to capturing the spinner.

**Movement** is what the route keeps doing after it arrives. By default
the collector pins animations, freezes GIFs, waits for fonts and images,
and hides scrollbars. It records the [stabilization recipe](stabilization.md#the-baseline-remembers).
A later run with a different recipe can still compare the approved image
and names the recipe change.

What that cannot cover is content whose value is genuinely different each time:
a clock, a build id, a carousel driven by a timer in JavaScript, a third-party
embed. Name those and exclude them by selector:

```json
// a fragment of variance.config.json
{
  "ignore": [
    {
      "id": "checkout-clock",
      "reason": "renders wall time, which changes on every run",
      "select": ".site-header time"
    }
  ]
}
```

An ignore is not a tolerance: it excludes one named place, the reason is
required, every run names the rules that caught nothing, and a subject that went
green because a rule absorbed the difference is reported as `ignored` rather
than `unchanged`. [Ignores](ignores.md) covers the other form, which matches a
difference shape rather than a place. [Stabilization](stabilization.md) is what
is done to the page and what it costs; [flakiness](flakiness.md) is which causes
get absorbed and which you see as findings.

## Run the first review loop

If you already have a report, go straight to the HTML step below. A new
capture can replace the report and images you were about to review.

For a first capture, leave your application running. From the directory
containing `variance.config.json`, check the browser and fonts, then capture
the route.

```bash
npm exec -- variance doctor
npm exec -- variance run
```

With this one route and no baseline, look for `1 new`. A complete run can
exit `0` while `checkout/empty` still awaits approval.

Write the HTML report beside the JSON file so its image links work.

```bash
npm exec -- variance report --format html > .variance/report.html
```

Open `.variance/report.html` in a browser and inspect `checkout/empty`.
Check that it shows the empty checkout at the intended size and that the
page finished loading. If the page is incomplete, [set a readiness
condition](#routes-that-will-not-hold-still), capture it again and review
the new image.

Approve the id you checked. Use the same report and image files you just
reviewed.

```bash
npm exec -- variance accept checkout/empty
```

Look for `[accepted] checkout/empty`. The CLI stores the existing candidate
without repainting the route. If the candidate or its metadata is missing,
restore the files from the reviewed run or capture and review a new one.

Run the comparison again without changing the application.

```bash
npm exec -- variance run
```

Expect `1 unchanged`. If the route still appears as `new`, check the id and
the configured baseline directory. If it appears as `changed`, inspect the
difference and [check whether the route is stable](flakiness.md) before
approving another image.

## Run it in CI

A pull request that changes a route should show the reviewer the change and let
them accept it there. On GitHub, add
[the three workflow files of the whole job](placement.md#the-whole-job). The pull
request then gets a red check and one comment, with the leading change before and
after, a link to the full report and a box that accepts the change.

If you [keep the baselines in git](#choose-who-keeps-the-baselines), use
[the job for git](placement.md#git) instead. Its comment has the pictures and the
report, and a reviewer accepts by running the workflow on the branch.

Two things differ for a served route.

**Start your application in the job.** Nothing in Variance starts it. In
`variance.yml`, replace `npm run build-storybook` with your build and your server,
and wait until the server answers:

```yaml
- run: npm run build
- run: |
    npm start &
    curl --silent --fail --output /dev/null --retry 30 --retry-delay 2 --retry-connrefused http://localhost:3000
```

The URLs in the collector must resolve on the CI machine. For static output, leave
out the server and point the collector at `directory: './build'`, which the
collector serves itself.

**Let CI paint the baselines.** The runner's browser and fonts are not your
laptop's, so an image you approved on the laptop can differ from the one CI
paints. With the whole job, the first push to `main` records the baselines in the
CI cache. An image you approve on your laptop does not change
what a pull request is compared with.

On another CI system, `variance run` gives the exit code and the files. `0` means
nothing needs review, and a run with only new routes can exit `0`. `1` means a
changed route or a failed collection. `2` means the run did not happen, so correct
the setup first. An exit code alone gives a reviewer a red check with nothing to
look at, so publish `.variance/report.html`, `.variance/report.json` and
`.variance/images/` together, and link them from the pull request.
[Baseline placement](placement.md#who-accepts-a-change) compares the ways a
reviewer can accept.

## Go deeper

Read [baseline placement](placement.md) before choosing where approved route
images live, or [running less of the suite](selecting.md) before narrowing a
large route suite to the routes an edit can reach. The
[`@variance-authority/route-collector` reference](../packages/route-collector/README.md)
owns responsive widths, capturing a route on a machine that cannot talk to your
asset origin, sitemap and static-directory discovery, and the complete option
contract.
