---
"@variance-authority/sense": patch
---

`variance proves` breaks a branch to be always taken under every test that reaches its condition, not only the tests that entered its body. A test that reaches the condition and never takes it is asked too, so an assertion that would notice the branch forced on is judged.
