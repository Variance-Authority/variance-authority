# Checkout example

This directory is the executable source of the terminals on the landing page.
A small shop prices a cart, applies a coupon under a pricing policy and prints
a receipt; each terminal is a `variance` command asked about that shop, and its
output as the command printed it.

## What it produces

`generate` rebuilds a throwaway git repository under `.work/` from [`shop/`](shop),
gives it a short dated mainline history, records one Vitest run and four story recordings, and writes one
file per question to [`artifacts/`](artifacts), all of which are committed:

| Artifact | Command | The question |
| --- | --- | --- |
| [`orientation.txt`](artifacts/orientation.txt) | `variance ask discover --to src/pricing/policy.ts --text coupon --except-path '\.test\.ts$'` | Which code reaches the pricing policy and handles coupons, outside the tests? |
| [`change.txt`](artifacts/change.txt) | `variance covering --since HEAD` | Which tests does an edit to `applyDiscount` reach? |
| [`execution.txt`](artifacts/execution.txt) | `variance story --name <test> --compare outcome` | The coupon test passed, then failed after a coupon's minimum moved: what ran differently? |
| [`coordination.txt`](artifacts/coordination.txt) | `variance ask concurrent --files <path>:<line>` | Is another worktree already changing the line of `applyDiscount` the shop plans to edit? |

The one rewrite is a path: an absolute path into `.work/` names the machine
that ran it, so it is printed relative to the shop. The coordination question runs with a `gh` that exits 1, as an installed one does on a local origin, so every machine prints the same last line until #1996 is fixed. Three lines carry the time of
the run and change on every run: the snapshot time in `orientation.txt` and
the age of the run on two lines of `change.txt`. Any other difference from a fresh run means
the product changed.

## Run it

From the repository root, after `yarn install && yarn build`:

```bash
yarn workspace @variance-authority/example-checkout-case generate
```

It takes a few seconds. [`scripts/run-case.mjs`](scripts/run-case.mjs) runs the
case and returns each terminal; `generate` writes them. The shop's own tests run
only inside that repository, never in this one's suite.

The integration test in [`src/`](src) runs the case again and checks that every
committed artifact is what the commands print today, apart from the three
time-bearing lines:

```bash
yarn vitest run --config vitest.integration.config.mts examples/checkout-case
```
