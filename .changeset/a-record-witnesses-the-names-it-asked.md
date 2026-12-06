---
"@variance-authority/sense": patch
---

`variance index` resolves a source record again only when a path comes or goes under a name its requests could have landed on, rather than anywhere in a directory they looked in. A file added beside `button.ts` no longer resolves again every importer of `./button`; a file added as `button.tsx`, `button/index.ts` or `Button.ts` still does. A stylesheet request watches its Sass partial too, a requested directory holding a `package.json` is watched whole, and a Java package, a Swift target and a request naming the repository root are still watched whole. A record an earlier version wrote keeps watching whole directories until something resolves it again.
