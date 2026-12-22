---
'@variance-authority/package': patch
'@variance-authority/sense': patch
---

An `exports` subpath written as one path to built JavaScript, such as `"./cart": "./dist/cart.js"`, opens the TypeScript source it is compiled from, whether or not the package is built. The package's `tsconfig.json` names that source through `rootDir` and `outDir`. Before, such a subpath opened nothing: its names were missing from the package's published surface, and `variance ask symbol` did not list the entry that publishes a name.

A key of the object a CommonJS module hands out, such as `read` in `export = { read: held.read }`, is listed as a `const` at the line that writes it. Before, one such key in a published entry kept `variance index` from publishing any answer to `ask symbol`.
