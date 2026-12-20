---
'@variance-authority/sense': patch
---

A story recorded on a DOM that runs in Node, such as jsdom or happy-dom, names a page's nodes by tag and attributes only and reads none of their text. Reading it asked the page for each node's child list, and jsdom 26 rebuilds a list it handed out on every later insert, so recording made a test's own inserts quadratic. A browser page's story still names nodes by their text.
