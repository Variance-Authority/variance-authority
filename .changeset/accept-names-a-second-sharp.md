---
"@variance-authority/png-sharp": minor
"@variance-authority/store": patch
"@variance-authority/cli": patch
---

When sharp does not load, `variance accept` and the `decoder: "sharp"` setting now say why when the cause is a second sharp in the dependency tree. They name the libvips version this sharp pins, the version its binary found and where it was found, and the fix: one sharp version, set with `resolutions` (yarn) or `overrides` (npm, pnpm). Before, the message only pointed at sharp's install guide. The advice comes from `sharpLoadAdvice`, exported from `@variance-authority/png-sharp/load-failure`, which reads the installed packages without loading them.
