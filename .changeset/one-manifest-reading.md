---
'@variance-authority/sense': minor
'@variance-authority/package': patch
---

What a workspace publishes is read from its manifests by one reader, in the native addon. `variance index` and `@variance-authority/package` each had their own, so a change to one could leave `ask symbol` and `readOfferings` naming different entries.

The checkout `openWorkspace` returns, from `@variance-authority/sense/checkout`, answers two new questions: `offerings(fields)`, the subpaths each published package opens with the source file behind each, and `targets()`, the package names and specifiers an import between packages is followed into. Its `holds(path)`, `text(path)` and `files(dir, pattern)` are gone: they served the reader that was removed. `readTexts`, from the same entry, reads a file's text.

`@variance-authority/package` no longer depends on `tinyglobby` or `yaml`.

`readOfferings` follows `extends` for `outDir` and `rootDir` when the base sits beside the package's tsconfig, as TypeScript does, so a package that keeps them in `tsconfig.build.json` opens its source. When that base does not parse, the subpaths that depend on it are named under `unreadable`, or thrown without `tolerant`.

Both readings, the index's included, take `extends: "./config"` from `config.json` before `config/tsconfig.json`, as TypeScript does.
