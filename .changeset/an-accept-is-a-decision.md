---
"@variance-authority/core": minor
"@variance-authority/observe": minor
"@variance-authority/report": minor
"@variance-authority/store": minor
"@variance-authority/cli": minor
"@variance-authority/mcp": minor
"@variance-authority/tribunal": minor
---

Accepting a picture on a pull request no longer asks you again because another pull request changed the same picture somewhere else. With baselines in the CI cache, an accept now keeps the two pictures you compared, and a later run compares with the newest baseline on `main` and passes only the difference you accepted. It asks again when `main` or your branch changed the picture in that place, or when the picture changed size. Before, the accepted picture stood in for the baseline, so a change that reached `main` after your accept could pass on your pull request unseen. A subject passed this way is reported as `ignored` with `signals.accepted`, which holds the verdict it had (`changed` or `new`), and the run names it. Accepts saved by an earlier version are not read, so tick the box again on a pull request that is open while you upgrade. `observeAgainstBaseline` takes `accepted`, which looks up what a person accepted for a subject. `signals.document` is now optional: a subject with no baseline has no earlier document to compare. `promotionOf` and `whyNotWhole` take a second argument, `'pull-request'`, which answers for an accept a pull request keeps and adds the kind `settled-by-rule`. `@variance-authority/store` no longer exports `layBaselines`.
