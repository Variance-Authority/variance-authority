---
"@variance-authority/sense": patch
---

`testSelectionProbes` builds a React Server Components application. A build
made by `@vitejs/plugin-rsc`, the plugin vinext runs on, stopped at the first
file with a function in it and at every `"use client"` module, because the
plugin returns an empty source map for the text it writes in place of one. Text
that holds none of the file's code is now recorded as the module loaded, and a
client module's functions are recorded where they run.
