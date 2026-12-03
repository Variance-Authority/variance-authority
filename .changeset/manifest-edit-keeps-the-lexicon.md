---
"@variance-authority/sense": patch
---

`variance index` no longer resolves every workspace dependency again when a `package.json` edit changes no workspace's name or declared dependencies, such as a description, a version or a dependency's version range. The dependency lexicon reads the manifests that moved, finds every workspace as it held it, and writes its catalogue again with only those manifests' stamps renewed, equal to the one a refresh from nothing writes. A manifest an installed entry reads, and an edit that adds, removes or renames a dependency or a workspace, still make the catalogue again. On Kibana a description added to one package's manifest took the lexicon from about 0.28 s to about 0.10 s.
