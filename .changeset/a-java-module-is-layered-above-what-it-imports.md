---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance ask orient`'s map now layers a package above the packages its Python, Rust, Java, Kotlin or Swift files import, as it already did for JavaScript and TypeScript. Before, an import whose target was not a JavaScript or TypeScript file added no edge, so a multi-module Maven repository showed nearly every module in layer 1. An import of a stylesheet still adds none.
