---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

A named re-export added to a file, removed from it or pointed at another module, such as `export { Button } from './button'` or `export * as icons from './icons'`, selects the tests that read that name through the file. It used to select every test that loaded the file, which for a package index is most of the suite. When loading the module does something, declare it in the package's `sideEffects`, as for an import. `export * from` and `export {} from` still select every test that loaded the file, and so does any re-export when `variance select` reads a journey file, which goes by changed lines.

`variance reach`, `variance run` and `variance select --precision symbol` now reach every importer of a changed file that its package's `sideEffects` declares, or that starts or stops loading a declared one. They followed only the exports that moved. `variance reach` brings the source index up to the checkout before it reads it, so it no longer needs `variance index` after each edit. With `source.relations` off, `variance run --since` reads the source index when a change adds or removes an import, to see what the import loads, and where it cannot, observes every subject that loaded the file and prints why. `seedPaths` and the taint reader refuse with an error where the native addon is unavailable, as a scan does. The line printed for a file names an import no file graph could follow, and a selection from a journey file says when it charges the changed lines alone.
