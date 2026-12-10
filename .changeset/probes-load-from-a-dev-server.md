---
"@variance-authority/sense": patch
---

A page opened from a Vite dev server whose config holds `testSelectionProbes()` renders and is recorded. With the default placement each probed module imported the collector by a name only a bundler resolves, so the browser refused it and the page stayed blank.
