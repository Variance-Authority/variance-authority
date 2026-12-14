# Why Variance answers can differ

A report can say `1 unchanged` when its pixels matched and its document signal
changed. This capture supplied no accessibility result. Source and test answers
describe different evidence too.

<a id="ask-more-of-the-run-you-already-have"></a>
<a id="read-a-run-back"></a>

## What the capture observed

In the [visual tutorial](tutorial-ui-evidence.md#read-both-signals), you replace
a `div` with a `section` labelled “Account”. The browser still draws “Your plan
is active.” in the same place. The [subject](information.md#things-a-run-addresses)
is `account`, the name you gave that UI state so you could compare it again.

The image matches the approved baseline, so the [verdict](information.md#verdicts)
for this capture is `unchanged`. The document signal records the markup change.

How does the browser expose the new section? That question needs a
reading of the browser’s accessibility tree. The report has no
`signals.accessibility` field. A [Playwright observation](start-playwright.md#observe-the-state)
can produce a `changed` verdict when that tree changes and the pixels match.

The [report summary](agent-cli.md#read-the-summary) distinguishes other
outcomes that matter for review.

- A subject marked `failed`, `excluded` or `unreached` has no verdict.
- [Unstable](flakiness.md) means two consecutive readings disagreed, which
  prevents approval.
- [Order-dependent](flakiness.md#test-order-and-shared-state) means the subject
  differed in a shared session and matched the baseline alone. Which code wrote
  the shared state remains unknown.

## What the source declares

In the [renamed import example](tutorial-source.md#find-the-renamed-import),
`checkout.mjs` imports `applyDiscount` as `discount`. The
[source index](source-index.md) connects `discount(600)` on line 2 to that
export without running the shop. If you add a caller in `receipt.mjs`, the
earlier index still lists only `checkout.mjs` until you refresh it.

## What the test exercised

In a [separate checkout example](../examples/checkout-case), six tests ran
`applyDiscount`. Four ran the lines that limit the discount. After you edit
the cap, [`npm exec -- variance covering --since HEAD`](../examples/checkout-case/artifacts/change.txt)
lists those cases from the [execution record](execution-record.md) for the
version at the base of the diff.

Which test checks the cap? The [receipt test](../examples/checkout-case/shop/receipt/receipt.test.ts)
checks the printed lines for a 10% coupon. The
[policy test](../examples/checkout-case/shop/pricing/policy.test.ts) applies a
half-price coupon to 40,000 cents with a 25% cap and expects a 10,000-cent
discount. Coverage identifies both tests. **The assertion in the policy test
would catch the removal of the cap.**

<a id="decisions-memory-and-consumers"></a>

## When an answer carries forward

In the [pricing service example](../cases/journey-tracing-case/README.md#the-question-the-outer-file-asks),
the Playwright driver assigns an execution ID. The browser sends it to the
service in a cookie. The service announces the currency and records which
branch ran under that ID. The euro test waits for the announcement and checks
that the page displays `1200 EUR`.

For a simulated edit to the euro return line, `selectTestFiles` reads that
record and returns only `euros.spec.mjs`. To [skip a test file](selection-safety.md#what-a-skip-promises),
`variance select` also needs a complete, passing run of that file. The example
deletes its temporary record afterward. It writes no visual report.

[What you keep](information.md#where-the-run-ends-and-the-next-one-begins)
determines what you can ask later. Keep the execution record for later edits,
the visual report and its images for review, and approved baselines for future
comparisons. [Sharing evidence](sharing.md) leaves approval with the reviewer.
The [changelog](changelog.md) records why a baseline changed.
[History](history.md) can show whether a change recurs.

<a id="five-ways-in-no-required-pipeline"></a>
<a id="bring-the-tools-you-already-trust"></a>
<a id="read-the-mechanism-when-you-need-it"></a>

## Choose what would answer the remaining question

You can start with any of these questions. Check what your existing tool can
measure, which subject it observed, under what conditions and where each
reading came from.
[Asking a completed report](agent-questions.md#review-a-completed-visual-run)
through the CLI or [MCP](agent-mcp.md) cannot supply a missing reading.

| What do you still need to know? | Where to look |
| --- | --- |
| Which tests ran the lines I edited? | [Run relevant work](run-relevant-work.md) |
| Which branch did the service run? | [Understand an execution](understand-execution.md) |
| How does the browser expose the section? | [Understand an interface](understand-interface.md) |
| Which component drew the changed region? | [Explain variance](explain-variance.md) |
| Can my existing test capture the state I need? | [Compose an observation](compose-observation.md) |
