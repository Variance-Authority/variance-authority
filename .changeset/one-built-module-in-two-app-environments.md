---
"@variance-authority/sense": patch
---

A Vite dev server with `testSelectionProbes` no longer fails at random on a module that two environments transform at once, or whose file is saved while it is transformed. It said "left no map back" of a built module that ships its source map, and "a text for it that is not the file on disk" of a source file. A file that another plugin loads without a source map can still be refused when it is saved during its transform.
