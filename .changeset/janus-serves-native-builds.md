---
"@variance-authority/sense": minor
"@variance-authority/cli": patch
---

`variance janus` and `variance proves` serve the old text to Rspack under Rstest and to Rolldown under `vite build`, which read source below Node: the `withTestSelection` loader and the `testSelectionProbes` plugin hand it over. A run without them still fails as unread. A file the change added stops the run with its name, rather than building the new text: under Rstest any file the build resolves, under `vite build` one the plugin is asked to load. No module built from an old text is left in Rstest's build cache for a later run.
