---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

A file declared in `entrypoints` is production, though its folder is called `e2e` or `test`

`variance ask orient --roles` read `app/e2e/page.tsx` as a test, and declaring
it changed nothing. A declared file now stays a test only when its own name says
so, as `page.test.tsx` does, or when a folder test tools own by name holds it,
such as `__tests__`. With no `entrypoints`, every role is what it was.
