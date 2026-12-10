---
"@variance-authority/sense": minor
"@variance-authority/cli": patch
---

`variance janus` and `variance proves` serve the old text to Rspack under Rstest and to Rolldown under `vite build`, which read source below Node: the `withTestSelection` loader and the `testSelectionProbes` plugin hand it over. A run without them still fails as unread. A file the change added that such a build finds stops the run with its name, rather than building the new text.
