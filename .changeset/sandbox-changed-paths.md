---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

With `variance daemon` running, a test run learns which files changed without scanning the checkout, inside a sandbox too: it needs no socket. The daemon answers before it updates the index, and a run that gets no answer in 2 seconds has Git read the checkout.
