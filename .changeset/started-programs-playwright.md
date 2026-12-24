---
'@variance-authority/sense': minor
'@variance-authority/playwright-test': minor
---

A Playwright recording names the Node programs each spec started

A configuration wrapped in `withTestSelection` watches its workers, and every spec
is given all its worker started. A spec with an attempt that gave no answer, such as
one whose worker died, reads as unwatched. No selection reads the starts yet.
