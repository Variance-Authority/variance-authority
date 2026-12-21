---
'@variance-authority/package': patch
---

An `exports` subpath written as one path to built JavaScript, such as `"./cart": "./dist/cart.js"`, opens the TypeScript source it is compiled from, whether or not the package is built. The package's `tsconfig.json` names that source through `rootDir` and `outDir`. Before, such a subpath opened nothing, and its names were missing from the package's published surface.
