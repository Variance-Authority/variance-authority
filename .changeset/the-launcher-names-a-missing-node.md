---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

When `node` is not on `PATH`, a `variance` command the native launcher hands to Node now says so: it names `node` and `PATH` and exits 127, instead of printing `variance: No such file or directory (os error 2)`. A missing `bin.js` beside the launcher is named by its path.
