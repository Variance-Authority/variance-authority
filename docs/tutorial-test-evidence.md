# Read recorded test evidence

You can read this pinned shop example without installing the CLI. It answers one question: for a change to the coupon share cap, which recorded case should you open first?

## Choose a case to open

Imagine changing the cap in `applyDiscount`. The coverage report lists four cases for the part of the function on lines 21–24.

- a coupon code is read whatever its case and spacing
- a coupon over its minimum takes its share off the total
- no coupon takes more than the policy allows
- a receipt names the coupon and the amount it took off

Which case would you open first to check how the cap works?

## Read the recorded cases

The [orientation output](../examples/checkout-case/artifacts/orientation.txt) includes this path:

```text
3 src/receipt/receipt.ts (type import) → src/checkout/checkout.ts → …
```

That is an import relationship, not evidence that a test ran the receipt code. The [coverage report](../examples/checkout-case/artifacts/change.txt) shows which cases actually entered the changed function. It reads the saved record recorded at commit `40f68a171ed9c538621d93e0a1e634129727595a`. The report says the cases ran over `apply-discount.ts` as held at the diff's base:

```text
  src/pricing/apply-discount.ts
    12-25 function applyDiscount — 6 cases
      src/pricing/policy.test.ts > no coupon takes more than the policy allows
    21-24 continuation applyDiscount — 4 cases
      src/pricing/policy.test.ts > no coupon takes more than the policy allows
```

Of the six cases in the function, four reached the continuation. Open [the policy test](../examples/checkout-case/shop/pricing/policy.test.ts): it passes a `HALF` coupon and a `maxCouponShare` of `0.25`, then expects `capped.discountCents` to be `10_000`. That is the case to inspect for the cap change.

The report also lists two cases from `receipt.test.ts` entering `applyDiscount`. Those are recorded executions; the type-only import shown by orientation is not. Use the coverage report for what tests ran, and use the import path only to understand how the source connects.

## Choose the next check

Read the named case's assertion in its source before deciding whether the proposed cap is correct. The [execution record](execution-record.md) shows which code the case entered; it does not contain the test's steps or assertion text. These are pinned readings from the example's recorded base, not a live report about another checkout.

For a separate example about a coupon minimum changing, read the [optional recorded story](../examples/checkout-case/artifacts/execution.txt).
