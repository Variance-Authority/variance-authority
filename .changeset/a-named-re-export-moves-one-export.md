---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

A named re-export added to a file, removed from it or pointed at another module, such as `export { Button } from './button'` or `export * as icons from './icons'`, selects the tests that read that name through the file. It used to select every test that loaded the file, which for a package index is most of the suite. When loading the module does something, declare it in the package's `sideEffects`, as for an import. `export * from` and `export {} from` still select every test that loaded the file.
