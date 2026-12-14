---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` reads whether a test failed under a break from its runner, where the recording keeps the runner's word. A test Jest fails after its body ran to the end, on a snapshot that does not match or on an `expect` in `afterEach`, counts as failed. A test expected to fail, such as `it.failing`, is judged.
