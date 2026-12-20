---
'@variance-authority/sense': patch
---

A story's page watch names a node by its text without asking the page for a child list or a sibling, so recording no longer makes a test's own inserts quadratic under jsdom 26, which rebuilt a handed-out `childNodes` on every later insert. A walk by `nextSibling` would have been quadratic in its own read on happy-dom, which finds a sibling by searching its parent's children. Names and lines are unchanged.
