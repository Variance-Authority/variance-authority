---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

When Git can list a checkout, `variance index` now reads each package's `tsconfig.json`, `exports` targets and their sources from the files Git lists. Imports already resolve through that same listing. Where a package's `tsconfig.json` extends a base config Git does not list, `ask packages` and `ask search` no longer take that base's `customConditions`. Editing or deleting a file Git does not list no longer moves an entry `ask packages` opens. Where Git cannot list the checkout, the files on the disk are read, as before.
