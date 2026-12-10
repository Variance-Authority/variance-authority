---
"@variance-authority/sense": patch
---

An app whose Vite config holds `testSelectionProbes()` renders and is recorded when a browser opens it from the dev server, and renders when the dev server runs it on the server, on Vite 6 and later. With the default placement each probed module imported the collector by a name only a bundler resolves, so the page stayed blank or the server answered 500.
