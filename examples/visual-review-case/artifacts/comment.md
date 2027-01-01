<!-- variance-authority: pr-docket v2 project=visual-review-case -->

## Visual variance in project `visual-review-case` — 1 subject(s) need review

Cause: **`Notice`** at `examples/visual-review-case/src/plans.js:78`, and 2 more cause(s)

<img src="https://raw.githubusercontent.com/Variance-Authority/variance-authority/main/examples/visual-review-case/artifacts/images/pricing-plans.change.png" alt="pricing-plans: before beside after, the change marked">

Cause: **`ChooseButton`** at `examples/visual-review-case/src/plans.js:64`

Cause: **`PlanCard`** at `examples/visual-review-case/src/plans.js:91`

<details><summary>Causes, coverage and what painted the images</summary>

### Causes

1. **`Notice`** — the cause in 1 subject, 21120px
    `examples/visual-review-case/src/plans.js:78`
    in `main → region "Plans"`
    `Notice: paragraph "Prices change on 1 March." added`
    seen in `pricing-plans`

2. **`ChooseButton`** — the cause in 1 subject, 3670px
    `examples/visual-review-case/src/plans.js:64`
    in `main → region "Plans" → list item 2 of 3 → button "Choose"`
    seen in `pricing-plans`

3. **`PlanCard`** — the cause in 1 subject, 1440px
    `examples/visual-review-case/src/plans.js:91`
    in `main → region "Plans" → list item 2 of 3` and 1 other place
    seen in `pricing-plans`

playwright-chromium (chromium@156.0.8078.4, darwin/arm64, 1x) · durable retention · 2026-12-31T02:05:17.790Z

</details>
