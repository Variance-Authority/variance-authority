---
'@variance-authority/sense': minor
'@variance-authority/package': patch
---

The subpaths a workspace publishes, and the source behind each, are read from its manifests by one reader, in the native addon. `variance index` and `@variance-authority/package` each had their own, and where any package publishes a wildcard the index was built with the second. So one package's wildcard could make `ask symbol` say it cannot tell whether another package, one that inherits its `outDir`, publishes a name.

The checkout `openWorkspace` returns, from `@variance-authority/sense/checkout`, answers one new question: `offerings(fields)`, the subpaths each published package opens with the source file behind each. Its `holds(path)`, `text(path)` and `files(dir, pattern)` are gone: they served the reader that was removed. `readTexts`, from the same entry, reads a file's text.

`@variance-authority/package` no longer depends on `tinyglobby`.

`readOfferings` follows `extends` for `outDir` and `rootDir` when the base sits beside the package's tsconfig, as `variance index` already did, so a package that keeps them in `tsconfig.build.json` opens its source. Under an inherited `outDir`, a JavaScript entry with no source behind it or no `rootDir` to find it by, and a wildcard such as `./dist/*.js`, open nothing, where the built declarations opened before. When a base does not parse, the subpaths that depend on it are named under `unreadable`, or thrown without `tolerant`.

Both now answer the same in four places where `variance index` was wrong:

- an entry that opens with a slash starts at the package, not at the root of the file system, a wildcard included. `readOfferings` misspelled the subpaths of such a wildcard, and dropped a JavaScript target under `outDir`;
- an `outDir` above the package maps nothing back to source;
- an `outDir` written as an absolute path, or as one that leaves the package and returns, such as `../a/dist`, maps back to source. `readOfferings` did not map it either;
- `"extends": "./base"` reads `base.json` before a directory named `base`, as `tsc` does. The import walk reads `customConditions` by the same rule, so where both exist an import may resolve under another condition.

Where a mapped source is missing, the reason names the path without a leading `./`.

`readOfferings` also maps back through an absolute `rootDir`, reads a tsconfig that is empty, opens with a byte order mark or holds a `#` comment, and takes the last of a key written twice in `package.yaml`, where it threw. It declares a number written `010` there as the text `"010"`. The reason it gives for a file that does not parse is worded by the Rust parser.
