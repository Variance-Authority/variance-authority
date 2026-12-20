---
'@variance-authority/sense': patch
---

Recording stories no longer slows the page it watches. To name an added node, the story page watch used to read the node's `childNodes`. Up to jsdom 26, the version `jest-environment-jsdom` 30 ships, a node rebuilds that live list on every later insert, so a recorded test that appended rows ran quadratically and `--growth` marked hidden cost that only the recorder had added. The watch now walks no node's children: it names a node from its `textContent` and finds a node's own text by counting.
