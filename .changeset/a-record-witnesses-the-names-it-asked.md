---
"@variance-authority/sense": patch
---

`variance index` resolves a source record again only when a path comes or goes under a name its requests could have landed on, rather than anywhere in a directory they looked in. A file of another stem added beside `button.ts`, such as `card.ts`, no longer resolves again every importer of `./button`; a file added as `button.tsx`, `button.test.ts`, `button/index.ts` or `Button.ts` still does. A stylesheet request watches its Sass partial too, a directory whose `package.json` names its entry watches each path the resolver tried there, and a Java package, a Swift target and a request naming the repository root are still watched whole. A record an earlier version wrote keeps watching whole directories until something resolves it again.
