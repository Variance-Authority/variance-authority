# Watch a run that has not finished

You can click through an application and ask which code each click ran. A
local watcher lists the page and, when the request carries the page's cookie,
its service under the same id. See the [service
guide](../packages/sense/README.md#follow-one-execution-into-a-service) for
how the cookie joins them. The watcher keeps the run only in memory: stop
it, and the run is gone. Start with [watch an application you use by
hand](#watch-an-application-you-use-by-hand).

A Playwright suite that is still running? [Variance Authority](README.md) can
show what each test has heard, and from whom, while the suite is in flight.
Read the rest of this page when a test hangs, when you want to see which work a
test started and never finished, or when you want to stop a test and look at
the browser it left open. For one slow request, see [when each step of it
ran](#what-each-function-was-handed-and-when-it-ran). New here? Start with
[your first run](start.md).

## Start watching

A **watcher** is a small process that outlives your tests. Your suite reports to
it as it goes; you read it from any other shell while the suite is still in
flight. Both halves are `@variance-authority/vantage`, which arrives as a
dependency of the packages below rather than something you install yourself.
Start from a working Playwright suite. Run the watcher in its own terminal.

```bash
npm install --save-dev @variance-authority/cli @variance-authority/playwright-test
npm exec -- variance watch
```

It takes an ephemeral port and prints the one line the suite needs:

```
variance-authority is watching. Start the suite with this in its environment:

  VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:53393
```

In your fixture module, extend the suite’s `test` with `varianceFixtures`.

```ts
// tests/fixtures.ts
import { test as base, expect } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

export const test = base.extend(varianceFixtures);
export { expect };
```

Import `test` from that module in the specs you want to see. In a second
terminal, run the suite with the printed address. From a third terminal in
the project, ask for the tests that reported. Replace the example address
everywhere and use a test id from the first answer in the second query.

```bash
VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:53393 npx playwright test
```

```bash
npm exec -- variance ask run-signals --at http://127.0.0.1:53393
npm exec -- variance ask test-signals --test f8a1c2d3e4b5 --at http://127.0.0.1:53393
```

Questions that only read the watcher need no `variance.config.json`.
`variance ask diff --at <address>` uses your project config and compares the
watcher with its previous reading. With
`VARIANCE_AUTHORITY_VANTAGE` unset, `varianceFixtures` costs one environment read
per worker and reports nothing, so the fixtures stay in place in CI.

## The question a timeout cannot answer

A test that hangs reports the condition it *waited for*. Thirty seconds later,
in a process that has already torn down the page, the runner prints the
assertion that did not settle. That is the last thing the failure records, and
you already knew it.

The watcher answers the other half: what the test actually heard, and from whom.
An **announcement** is a call your application code made to
[`@variance-authority/event`](../packages/event) — `vae(location, subject,
action)` for something that happened, `vaStart` / `vaEnd` on the same three words
for work with a duration. Those three words are the announcing code's own
coordinates; the `subject` there is not a Variance Authority subject, and this
half of the toolkit never sees one. A test hears announcements only if it
destructures the `events` fixture. Each announcement names the **realm** it came from: `page` for the
browser, or the name a backend service reports under.

| What you see | What it means |
| --- | --- |
| The test is not in the listing at all | The suite is not reporting to this watcher. `VARIANCE_AUTHORITY_VANTAGE` was unset, or was set after the workers started, in which case it belongs to the next run. |
| The test is listed and `heard` is empty | A wiring fact, not a stall: the test takes no `events` fixture, or the code on that path announces nothing. |
| Announcements from realm `page`, none from the service | A request that never arrived, or never came back. |
| Announcements, then silence, with an entry in `pending` | The call that is hanging, named by the three words `vaStart` opened it with. |
| `waitingAt` is set on the test | The test stopped on purpose, at a `variance.observe()` call its author placed, and is holding the page until somebody releases it. |

Read the run listing before the announcements inside any one test. Silence in a
test that never reported to the watcher is a different fact from silence in a
test that did.

## Report from a runner that is not Playwright

`varianceFixtures` does all of this for you. If your suite runs under something
else, call the reporting end yourself. `openVantage()` reads
`VARIANCE_AUTHORITY_VANTAGE` and returns `undefined` when it is unset, or when it
names anything that is not `http:` on loopback:

```ts
import { openVantage } from '@variance-authority/vantage';

const vantage = openVantage();
vantage?.opened('t-1', { title: 'cart adds an item', file: 'cart.spec.ts', worker: 0 });
vantage?.closed('t-1', 'passed');
```

Call `openVantage()` once per worker process, not once per test. The id is never
inspected — it is the string every report about that test travels under, so pass
whatever your runner calls a test. `opened`, `heard`, `remarked`, `noted` and
`closed` are fire-and-forget: nothing in your test awaits them, and a watcher
that went away cannot fail the run it was watching.

`attachVantage()`, from `@variance-authority/vantage/attach`, is the watching end
and the only half that opens a socket. It takes an ephemeral port and returns the
address to start a run with, so two watchers on one machine never collide and you
never type a port. One watcher tracks one run; start a second watcher for a second
suite.

The two halves are separately versioned, and a suite pinned a minor behind the
watcher it reports to is the ordinary case. A watcher drops a report it cannot
read rather than half-reading it.

## What the watcher records about one test

| Field | What it answers |
| --- | --- |
| `state` | `running`, or the runner's own word for how it ended: `passed`, `failed`, `timedOut`, `skipped`, `interrupted` |
| `heard` | every announcement this test heard, oldest first |
| `pending` | work `vaStart` opened and `vaEnd` never closed |
| `remarks` | what the listener worked out and a wait could not see, such as how often a given realm has announced |
| `notes` | what the spec's author sent from a `snapshot` or `observe` call, and the `file:line` it was sent from |
| `waitingAt` | the `file:line:column` where this test has stopped, present only while it is stopped |
| `error` | the first four lines of the failure, when there was one |
| `forgotten`, `forgottenNotes` | entries dropped from the front to stay bounded |
| `id`, `file`, `project`, `worker`, `ordinal` | the runner's test id (a retry arrives as a different id), the spec file, the Playwright project, the worker, the arrival order |

`waitingAt` is not a sixth `state`. A test standing still is running.

Every read returns a snapshot: plain values that will not change again, so an
answer about a run in flight cannot shift while you are reading it.

One watcher keeps:

- the 200 newest tests
- per test, the 500 newest announcements
- per test, the 100 newest notes
- the 200 newest [executions](#watch-an-application-you-use-by-hand) of an
  application used by hand, one per request, or per load and click of a page
  that reports

Past those, entries drop from the front and are counted in `forgotten` and
`forgottenNotes`, so an empty list is never mistaken for a beginning that was
dropped. Dropped executions are counted in the answer that lists the rest.

`pending` is exact regardless: what is bounded is the list of announcements, not
the tally of work that opened and never closed.

## Watch an application you use by hand

You click through an application running on your machine, then ask which code
answered. The watcher lists each thing you did as its own **execution**, with
the functions and branches it ran. For a server alone an execution is one
request. For a page that reports as well, it is one load or one click, and
[the click's listing](#one-click-the-page-and-the-server) holds the page and
the server together.

[Set up the watcher and the application](#set-up-the-watcher-and-the-application)
before making a request. For timing, see [what each function was handed,
and when it ran](#what-each-function-was-handed-and-when-it-ran).

**Example transcript** after two requests to a pricing service. The address
and execution ids belong to this example.

```text
$ npm exec -- variance ask ran --at http://127.0.0.1:53393
2 execution(s) at http://127.0.0.1:53393.

  b4128c59-ac7c-45d3-abdd-882e39f0e906
  head pricing
      cases/journey-tracing-case/src/pricing.mjs:1 module
      cases/journey-tracing-case/src/pricing.mjs:6 quote entry
      cases/journey-tracing-case/src/pricing.mjs:7 quote if#0/then

  8f7fffec-33b8-4205-978f-ee5209482314
  head pricing
      cases/journey-tracing-case/src/pricing.mjs:1 module
      cases/journey-tracing-case/src/pricing.mjs:6 quote entry
      cases/journey-tracing-case/src/pricing.mjs:10 quote if#0/else
      cases/journey-tracing-case/src/pricing.mjs:11 quote if#0/after

Ran outside any request, or while a module loaded, and so listed under none of them:
  head pricing
      cases/journey-tracing-case/src/pricing.mjs:1 module
```

Executions are listed oldest first, so the request you just made is the last
one. `head pricing` is the process that ran it, under the name that
process chose. Each line below it is a **region** the request ran: a file, a
line, the function declared there, and the branch inside it. Both requests ran
`quote`, and each took a different side of its first `if`. What the process ran
before any request arrived is listed once, at the end.

### Set up the watcher and the application

Start the watcher in its own terminal. Replace the sample address in each
command with the one your watcher prints. Run `variance ask ran` from the
repository you built the application from.

```bash
npm install --save-dev @variance-authority/cli @variance-authority/sense
npm exec -- variance watch
```

```
  VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:53393
```

Build the application with the probes on. A probe is a counter the build puts
at the start of each function and each branch, which is how a request can say
what it ran. Under Vite that is one plugin, and it needs no test to exist. It
probes what that Vite build compiles: the page's bundle, and the server too
when Vite builds it. A server built another way takes the probes from its own
build;
[the build change](observability.md#journeys-the-flag-and-the-build-change)
has the Rspack and webpack form:

```ts
// vite.config.ts
import { testSelectionProbes } from '@variance-authority/sense/journal';

export default {
  plugins: [testSelectionProbes()],
};
```

Run the request handler inside `enter`, and start the process with two
variables: `VARIANCE_AUTHORITY_JOURNEYS=1` turns the reporting on, and the
address the watcher printed says where it goes. `enter` is what makes one
request one execution. It reads the request's cookies to recognise a request a
test drove, or one a reporting page sent for a click. You set no cookie
yourself, and a request without one is an execution of its own. `head` is the
name this process is listed under:

```ts
import { createServer } from 'node:http';
import { collectJourneys } from '@variance-authority/sense/journey';

const journeys = collectJourneys({ head: 'pricing' });

createServer((request, response) => {
  journeys.enter(request.headers.cookie, () => handle(request, response));
}).listen(3000);
```

```bash
VARIANCE_AUTHORITY_JOURNEYS=1 VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:53393 node dist/server.js
```

A framework that owns the request leaves no handler to wrap. Where the
application already runs Sentry or OpenTelemetry, hand that SDK to the head as
`trace` and leave `enter` out. `openTelemetry(api)` takes the place of
`sentry(Sentry)` for an OpenTelemetry provider:

```ts
import * as Sentry from '@sentry/node';
import { collectJourneys, sentry } from '@variance-authority/sense/journey';

collectJourneys({ head: 'pricing', trace: sentry(Sentry) });
```

The listing is then one execution per trace, named by the trace id, and not
one per request. A browser SDK that propagates its trace to the server makes
that one execution per page view: every request the page made is listed
together. A head handed a `trace` refuses to start without the watcher's
address, unless it [writes parts](across-dimensions.md) for a test run.

### One click, the page and the server

A page built with the same plugin lists what it ran once it calls `reportPage`
with the watcher's address. Each load is then one execution, and so is each
click or submit, with the page listed as `head page`. The page leaves that
execution in a cookie, which the browser sends with each request, so one click
lists the page and the server under one id. Under Vite the address reaches the
page through a `VITE_` variable:

```ts
// src/main.ts
import { reportPage } from '@variance-authority/sense/page';

reportPage(import.meta.env.VITE_VARIANCE_AUTHORITY_VANTAGE);
```

```bash
VITE_VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:53393 npx vite
```

`reportPage` takes any address as a string, so another bundler passes it its own
way. This is the answer after a shop page loaded and its one button was
clicked:

```bash
npm exec -- variance ask ran --at http://127.0.0.1:53393
```

```
2 execution(s) at http://127.0.0.1:53393.

  487f52532da13319b43de5752b33e60b
  head page
      shop.js:1 module
      shop.js:1 render entry
      shop.js:10 addEventListener.arg1 entry

  2672c02f017077310098b5896d03354e
  head pricing
      pricing.js:1 module
      pricing.js:1 quote entry
  head page
      shop.js:1 module
      shop.js:1 render entry
      shop.js:4 ask entry
      shop.js:5 ask await#0
      shop.js:5 ask await#1

Ran outside any request, or while a module loaded, and so listed under none of them:
  head pricing
      pricing.js:1 module
  head page
      shop.js:1 module
```

The first execution is the load. The second is the click: the page ran `ask`,
which sent a request, and the server answered it in `quote`. A click and the
submit it causes are one execution.

`variance ask ran` needs no `variance.config.json`. Rebuild after you edit a
file: a file changed since the build is listed with a count of its regions and no
names, because the names are read from your checkout and would no longer match
what ran.

If a head is missing from the result, check the producer that should report it:

- **No `head page`.** Check that the page build has `testSelectionProbes()`
  and that it calls `reportPage` with the watcher's address. See [page
  setup](../packages/sense/README.md#record-what-a-driven-page-executed).
- **No service under the click's id.** Confirm the page made a request, then
  check that the service head is enabled and `enter` receives the request's
  cookie. [Service setup](../packages/sense/README.md#follow-one-execution-into-a-service)
  and [the join](across-dimensions.md#what-each-process-writes-and-when-the-join-happens)
  explain the separate parts.

These limits keep the listing honest:

- A request a test drove is reported to that test's run, and is not listed here.
- Code that runs in the browser is listed only on a page that calls
  `reportPage`. Without it, only a process that calls `collectJourneys` reports.
- A request the page sends after the next click is listed under that later
  click. The click is a boundary and nothing more: the control clicked is not
  recorded.
- A handler the application put on `window` for the capture phase before
  `reportPage` was called runs ahead of the boundary, so what it runs is
  listed under the execution before its click.
- A server joins a click only when the browser sends it the page's cookies. A
  server on another origin that receives none lists its requests as executions
  of their own. A browser keeps cookies per host and not per port, so every
  application on `127.0.0.1` shares them, as two tabs of one application do: a
  request from one can be listed under a click in another.
- A page a test drives is that test's, with everything its collector holds.
  The Playwright recording claims each page before it loads, so `reportPage`
  installs nothing there; a helper that attaches to a page already reporting
  claims it at its first drain, and `reportPage` stops from then on. What the
  page sent before that drain is the watcher's and not the test's.
- The request for a document is listed apart from the load it starts: under
  the last execution of the page it replaces, whether a click led to it or a
  reload or a typed address did. A page the back button restores sends its
  requests unjoined until its next click.
- What a click ran is sent as the page starts to leave. What the page runs
  after that is reported by the next page of the same origin as part of its
  load, and is lost when the tab closes.
- A page that leaves with more than about 64 KiB unsent, which takes a few
  hundred modules run in its last half second, can lose it.
- An application started without either variable reports nothing, and
  `reportPage` given no address, or one that is not `http` on this machine,
  installs nothing. Both calls stay in place in production.

`--name <function>` and `--limit <n>` narrow the listing.
The agent skill
[installed with the CLI](agent-workspace-api.md)
has each of them, and what to do about a region that was not named.

### What each function was handed, and when it ran

Set the server up as in [watch an application you use by
hand](#watch-an-application-you-use-by-hand): a watcher, probes in its build and
its handler inside `enter`, or a `trace` in its place. Nothing the page does is needed. Then start it with a
third variable, `VARIANCE_AUTHORITY_STORY=1`:

```bash
VARIANCE_AUTHORITY_JOURNEYS=1 VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:53393 VARIANCE_AUTHORITY_STORY=1 node dist/server.js
```

`--story` now prints each of its executions as a [story](test-stories.md): the
functions it entered in the order it entered them, the branches each took, and
the arguments each was handed, spelled as
[a test story spells them](test-stories.md#what-each-function-was-handed).

```bash
npm exec -- variance ask ran --at http://127.0.0.1:53393 --story
```

This is one request to a checkout service that reads a basket, prices it and
charges for it:

```
1 execution(s) at http://127.0.0.1:53393.

  4676c665-28f5-49cf-b1df-fdc68f546bf3
  began 2026-11-25T03:33:30.968Z, 197.2 ms in all; each step: when it ran, then the time to the next recorded step and its share
  head shop
      in src: checkout.mjs
      1  checkout  checkout.mjs:3-8  +0.0 ms, then 0.1 ms (0%)
           » handed order='a-17'
      2  loadBasket  checkout.mjs:10-13  +0.1 ms, then 14.0 ms (7%)
           await 11 ×1
           » handed order='a-17'
      3  checkout  checkout.mjs:3-8  +14.0 ms, then 0.0 ms (0%)
           await 4 ×1
      4  priceOf  checkout.mjs:15-18  +14.0 ms, then 0.1 ms (0%)
           if 16  then ✗  else ×1
           » handed lines=ref1 Array(2)
      5  charge  checkout.mjs:20-23  +14.1 ms, then 182.1 ms (92%)
           await 21 ×1
           » handed total=75
      6  checkout  checkout.mjs:3-8  +196.2 ms, then 0.0 ms (0%)
           await 6 ×1
      7  confirm  checkout.mjs:25-27  +196.2 ms, then 0.9 ms (0%)
           » handed receipt=ref2 Object
```

Step 5 holds 92% of the request: the 182.1 ms from entering `charge` to the next
recorded step. `await 21 ×1` under it says that the code after the `await` on
line 21 ran within this step, so the step holds the wait. Where that code ran
after another function had returned, it is a step of its own: steps 3 and 6 are
`checkout` after its first and its last `await`.

Each step is the function, where it is, the branches it took under it, and what
it was handed under those, as [a test story](test-stories.md) prints it.

The line under the execution says when it began and how long it took, `in all`.
Where the end of any server or page listed was not seen, the line says the
length `as far as it was recorded`. The end is not seen of a request still
open, of a page, of a server that used a `trace` and no `enter` or that stamps
no times, or where the watcher left some of it out. Each step then has the time
from that beginning to the step, the time to the next recorded step, and what
share of that length it is. A server's last step runs to the moment the request
settled, where it ran inside `enter`.

- The time to the next step is elapsed time. It holds the work of any code the
  build put no probe in, and the time the code waited, for a query or a
  response. It is not the running time of the function named, which can call
  the next step and continue after it.
- The probes and the recording take time of their own, and a request that enters
  many functions pays it at each. The times and the shares are of the server
  with both in it.
- A step drawn once for several passes of a loop has the times of all its
  passes added up, and none where one of them has no next step. Its start is the
  first pass's.
- Where the server ran other work in the middle of that time, another request's
  or none's, such as a timer's, the step says `other work of the process in it`.
- Every server and page in an execution is placed from the same beginning, by
  the clock of the machine it ran on. When more than one is listed, the
  line says so: two machines whose clocks differ are placed apart by that much.
  They work at the same time, so their shares can add up to more than 100%.
- A request told again has another list under `told again`, which says how long
  after the list above ended it begins. Where that end was not seen, it is
  after the last recorded of the list. Two processes of one head name can
  tell lists that overlap, which have no time between them. That time is no
  step's, and where the watcher left lists out, one may have run in it. A server
  with a `trace` and no `enter` tells a request each turn of the event loop in
  which it ran, so there most of a wait is between two lists.
- The last step of a page, or of a turn under a `trace` alone, and the last step
  kept of a story that lost some, have no next step, and so only their start.
- A server that stamps no times is listed without them.

A live story shows arguments only: no variable a function declares, and
nothing a module holds at its top level. Two requests that run at once are
taped apart, each under its own execution. A request whose promises run on
after it settles is told again with what it ran since. The watcher keeps the
first 8 tellings of an execution from each head, up to 1 MiB of them, and
`--story` counts the rest. A head started without the variable tapes nothing,
and `--story` then says so and lists the regions as before. A request still
open has told nothing yet: its story arrives when it settles.

A page that calls `reportPage` tells its story when its build ran with
`VARIANCE_AUTHORITY_STORY=1`, such as
`VARIANCE_AUTHORITY_STORY=1 npx vite`: the build plugin reads the variable
as it is made, since a page has no environment of its own. A load or a click
is told once the page has run nothing more for it, at the next click, or as
the page leaves; one that runs again after that, as a response arrives, is
told again with what it ran since, or with the next click's story if that
click came first, since a page runs one execution at a time. Its story
carries what the page saw as well: each `console` line, and the notes a
browser test's story carries, such as a Suspense fallback, paint or a long
frame, told with the execution's end. The requests the page sent are not in it.
A story told as a click or the page's leaving ends it holds what a beacon
carries, about 32 KiB: its first steps and notes, and the rest counted as
steps and notes not taped.

## Reading it from an agent

`variance-authority-mcp --watch`, from
[`@variance-authority/mcp`](../packages/mcp), runs the same watcher over stdio
for an agent, and answers from the same snapshot: `variance_run_signals` lists
tests in opening order and marks the one still running, `variance_test_signals`
reads one test's announcements, the realm that sent each, and its unclosed work,
`variance_waiting` lists the tests that have stopped, `variance_ran` lists what an
application used by hand ran, and `variance_diff` answers what changed since the
preceding call.
The workflow is in [inspect a live run](agent-live-run.md).

## Stop a test where you want to look at it

Before pausing, use [an MCP watcher](#reading-it-from-an-agent) with
`variance_continue` or a custom watcher that can release the test.
The standalone CLI can list paused tests but cannot resume them.
Two calls on the `variance` fixture control the pause.
`variance.snapshot(note?)` sends what is here now and keeps going;
`variance.observe(note?)` sends it and then pauses the test — page still up,
network still whatever it was — until somebody releases it. Neither takes a line
number; both read their own from the stack.

```ts
import { expect, test } from './fixtures';

test('the cart settles', async ({ page, variance }) => {
  await page.getByRole('button', { name: 'Add' }).click();
  variance.snapshot('one item in');

  await page.getByRole('button', { name: 'Checkout' }).click();
  await variance.observe('before the card form appears');

  await expect(page.getByTestId('cart')).toBeVisible();
});
```

While a test stands still the runner's clock is stopped, and when it goes on it
has exactly the time it had before. Find the stopped tests from a shell:

```bash
npm exec -- variance ask waiting --at http://127.0.0.1:53393
```

Releasing is the one thing a one-shot shell command cannot do, because the run
lives in the watcher's memory and a CLI process has none. Release from the
process that is watching — over MCP with `variance_continue`, or from your own
watcher with `observatory.release(id)`. A release is spent exactly once, by the
stopped test's next poll, so two readers cannot let one test go twice and a
second release cannot land on whatever that test stops at next.

The test polls and the watcher replies: a stopped test polls for permission to
go on, so every way of losing the watcher ends the wait instead of extending it.
A wait ends in one of four words, and none of them fails the test:

| | |
| --- | --- |
| `continued` | a reader released it |
| `unwatched` | nothing was watching, so there was never anything to wait for |
| `released` | the watcher went away mid-wait |
| `expired` | nobody came within the timeout, ten minutes by default |

Leave both calls in the spec. With `VARIANCE_AUTHORITY_VANTAGE` unset, `observe`
returns `'unwatched'` immediately and `snapshot` sends nothing, so a spec that
has them runs straight through in CI — which is what separates them from the
`debugger;` and `.only` they stand in for. The spec-side calls and the tools that
find and release a stopped test are in [interrogate a test where it
stands](agent-interrogate.md).

## Nothing is written down

There is no report directory, no file to clean up, and no artifact to mistake for
evidence later. The memory that keeps a run belongs to the watcher; stop the
watcher and the run is gone.

There is also no authentication. The watcher answers anyone who can connect to
port, and loopback is the whole of the access control: `openVantage` refuses any
address that is not `http:` on `127.0.0.1`, `localhost` or `::1`, so a watcher
bound to a public interface will listen there and no run will report to it.

None of this changes a baseline, a comparison result or an exit code, and a suite
that never takes a screenshot reports exactly the same sentences as one that
does. This watcher does not save test or CI evidence. For a test record that
outlives the run, see the
[Jest record](../packages/sense/README.md#record-jest-journeys-without-selecting-tests).
To ask about completed evidence, see [query retained evidence](agent-mcp.md).
