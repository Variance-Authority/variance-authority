---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance proves` keeps the verdicts of a fine break when one of its tests cannot be judged in the shared Vitest runs. That happens when the test failed after its last attempt closed, for example in the teardown of a hook around it, or when its closing attempt went otherwise than its first. Every test the runs judged keeps its verdict, and the one they could not is counted as not judged.
