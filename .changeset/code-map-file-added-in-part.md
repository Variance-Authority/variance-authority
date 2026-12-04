---
"@variance-authority/sense": patch
---

`variance index` updates the code map in part when a file is added to a package or deleted from one, rather than folding it whole. The files counted are numbered again around the file that came or went; only that file and the files whose records import it are read again, and only the packages they sit in are derived again. A file moved from one package to another derives both. A file added that git marks generated or vendored is not counted, as a fold would not count it, and a package whose `package.json` offers files resolves its entries again. The state kept beside the map now names the files git marks generated, so the first `variance index` after upgrading folds the map once.
