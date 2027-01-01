---
"@variance-authority/playwright": patch
---

A subject drawn after one larger than the viewport gets the same picture as on a fresh page. In Chromium it could come out in another `monospace` font, and a different height, so adding or skipping a large subject turned an unrelated one red. A baseline drawn that way changes once, the next time its subject is drawn: accept it, and it stays.

A recipe's init script, such as `freeze-clock`, now runs in the first document of every page. It did not when the document could reach the network.
