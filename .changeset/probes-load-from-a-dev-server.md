---
"@variance-authority/sense": patch
---

An app whose Vite config holds `testSelectionProbes()` renders and is recorded when a browser opens it from the dev server, and renders when the dev server runs it on the server. With the default placement each probed module imported the collector by a name only a bundler resolves, so the page stayed blank or the server answered 500. On Vite 5, an app rendered on the server under a `base` other than `/` still needs `placement: 'before-transforms'`.
