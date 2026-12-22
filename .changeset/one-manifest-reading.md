---
'@variance-authority/sense': minor
'@variance-authority/package': patch
---

What a workspace publishes is read from its manifests by one reader, in the native addon. `variance index` and `@variance-authority/package` each had their own, and where any package publishes a wildcard the index was built with the second. So one package's wildcard could make `ask symbol` say it cannot tell whether another package, one that inherits its `outDir`, publishes a name.

The checkout `openWorkspace` returns, from `@variance-authority/sense/checkout`, answers two new questions: `offerings(fields)`, the subpaths each published package opens with the source file behind each, and `targets()`, the package names and specifiers an import between packages is followed into. Its `holds(path)`, `text(path)` and `files(dir, pattern)` are gone: they served the reader that was removed. `readTexts`, from the same entry, reads a file's text.

`@variance-authority/package` no longer depends on `tinyglobby` or `yaml`.

`readOfferings` follows `extends` for `outDir` and `rootDir` when the base sits beside the package's tsconfig, as `variance index` already did, so a package that keeps them in `tsconfig.build.json` opens its source. Under an inherited `outDir`, a JavaScript entry with no source behind it or no `rootDir` to find it by, and a wildcard such as `./dist/*.js`, open nothing, where the built declarations opened before. When a base does not parse, the subpaths that depend on it are named under `unreadable`, or thrown without `tolerant`.

`variance index` answers as `readOfferings` does in three places where it did not:

- an entry that opens with a slash starts at the package, not at the root of the file system;
- an `outDir` above the package maps nothing back to source;
- `"extends": "./base"` reads `base.json` before a directory named `base`, as `tsc` does.

Where a mapped source is missing, the reason it gives names the path without a leading `./`.
