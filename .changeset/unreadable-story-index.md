---
"@variance-authority/cli": patch
---

`variance run` over a Storybook that was not built, or whose index has no
entries, now says what is wrong with the index file and stops there. It used to
put that message under a sentence that called it a defect in the tool, and
follow it with a stack trace.
