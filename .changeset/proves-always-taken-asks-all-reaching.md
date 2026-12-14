---
"@variance-authority/sense": patch
---

`variance proves` breaks a branch to be always taken under every test that reaches its condition, not only the tests that entered its body. Before, a test that reached the condition and never took it was not asked, so an assertion that would notice the branch forced on went unjudged.
