---
"@variance-authority/cli": patch
---

The `variance-testing` skill keeps a test only when it runs what its name says, something no other test runs, and an assertion that reads what that region produces, so breaking the region fails it; a test that runs a region of its own and asserts nothing on it gets a new action, `assert what it runs`. The skill, the `variance-authority` skill's `covering` reference and the README say an `alone` range is one that a single case ran, and that the case fails when the range breaks only if one of its assertions reads what the range produces.
