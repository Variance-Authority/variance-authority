---
"@variance-authority/cli": minor
---

`variance review --format markdown` says whether the change edited the code that lost cases. Functions no case runs any more, and functions fewer cases run, are named under "in code the change edited", "in code the change did not edit", or "whether the change edited them is not known". Before, code run by fewer cases was counted as changed even when the change touched only documentation.
