---
"@variance-authority/cli": patch
---

The `variance-testing` skill tells an agent what to settle before it edits
anything for a failing test: what the requirement says should be true, and
whether the code or the test breaks it. Fixing the wrong one also makes the test
pass, and leaves the test protecting the mistake.
