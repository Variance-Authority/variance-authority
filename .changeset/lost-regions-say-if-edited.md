---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance review --format markdown` says whether the change edited the code that lost cases. Functions no case runs any more, and functions fewer cases run, are named under "in code the change edited" or "in code the change did not edit". Before, code run by fewer cases was counted as changed even when the change touched only documentation. In `review.json`, in `covering --against <record> --format json` and in what `caseMotion` returns, each such region carries `edited`. It is left out, and the comment says it is not known, for a function whose only changed line also opens or closes a function nested in it, as in `xs.map((x) => {`, and for a `review.json` kept by an older version.

A list of moved functions in `covering`, `coverage` and `review` names the first four and counts the rest, where past four it gave only a count, and it names a method apart from its class.

`variance grow` marks as changed only the branches of the callback a change is in. Before, it marked those of every callback of the same name in the file. A branch outside every function is marked when the change edited the top level.
