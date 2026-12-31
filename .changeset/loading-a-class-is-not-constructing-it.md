---
"@variance-authority/sense": patch
---

A test that only imports a class whose constructor declares a parameter property, such as `constructor(readonly name: string)`, is no longer recorded as having run that constructor, so an edit to it selects the tests that construct the class.

The same correction reaches other compiled code: a loop, branch or closure on an indented line is no longer recorded as run because the code in front of it ran.
