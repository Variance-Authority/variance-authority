---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance review --format markdown` says whether the change edited the code that lost cases. Functions no case runs any more, and functions fewer cases run, are named under "in code the change edited" or "in code the change did not edit". Before, code run by fewer cases was counted as changed even when the change touched only documentation. In `review.json`, and in what `caseMotion` returns, each such region carries `edited`; for a `review.json` kept before that, the comment says it is not known.
