---
"@variance-authority/cli": patch
---

The `variance-authority` skill now says that a suite with `"relations": false` still follows a `/// <depends path="…" />` line, to the tests that ran the module holding it. It used to say the line was ignored and send the file to `before`, which runs the whole suite.
