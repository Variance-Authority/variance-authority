---
'@variance-authority/sense': patch
---

A story's page watch walks a node's children by sibling instead of asking for its child list, so recording no longer makes a test's own inserts quadratic under jsdom 26, which rebuilt a handed-out `childNodes` on every later insert. A node's name stops being read once it holds more text than a line shows. Names and lines are unchanged.
