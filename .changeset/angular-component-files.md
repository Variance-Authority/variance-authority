---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

An edit to an Angular component's template or stylesheet reaches the component and its tests. The source scan reads the strings in `templateUrl`, `styleUrl` and `styleUrls` of a class decorated with `Component` from `@angular/core` as requests from the component's own file, and one that names no file is listed under `unresolved`. `variance reach` walks from a changed file in a language it does not read when a file it does read names it, such as a template or an imported `.json`, where it left the file out and refused a diff of nothing else. A `/// <depends path=".github/check.yml" />`, whose first folder starts with a dot, is read from its own file and not as a package's name. The source index is written in a new format version, so the first `variance index` after the upgrade scans the whole checkout.
