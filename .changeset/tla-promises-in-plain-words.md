---
"@variance-authority/cli": patch
---

The `variance-testing` skill now starts a TLA+ model from promises: short Markdown files that say in plain words what must hold, why, and what a failure looks like. Each law of the model names the promise it keeps, and the failure a promise describes becomes a wrong policy that the model has to reject.
