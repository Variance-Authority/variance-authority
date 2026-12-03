---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance index` no longer resolves every workspace dependency again when a `package.json` edit changes no workspace's name or declared dependencies, such as a description, a version or a dependency's version range. The dependency lexicon reads only the manifests that moved and compares each with the workspace row it holds for it. When every one matches and no installed entry read it, the catalogue's bytes are written again with only those manifests' stamps renewed, equal to the catalogue a refresh from nothing writes. A manifest an installed entry reads, and an edit that adds, removes or renames a dependency or a workspace, still make the catalogue again. The lexicon line says which happened: `dependency lexicon: kept: …` when the catalogue was kept, and `dependency lexicon: kept, 1 edited manifest stamped again: …` when an edit was taken in. `refreshDependencyLexiconNative` returns `restamped`, the number of such manifests. The catalogue's format moves to version 10, so the first refresh after the update makes it again once.
