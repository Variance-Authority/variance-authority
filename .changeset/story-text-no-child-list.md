---
'@variance-authority/sense': patch
---

A story's page watch names a node by its text without asking the page for a child list or a sibling, so recording no longer makes a test's own inserts quadratic: jsdom through 31 rebuilt a handed-out `childNodes` on every later insert, and happy-dom finds a `nextSibling` by searching its parent's children. Names and lines are unchanged.
