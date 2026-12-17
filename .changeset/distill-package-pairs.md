---
'@variance-authority/distill': minor
'@variance-authority/cli': minor
---

`variance distill` over many test files now also says which packages load the most code no test enters from which other packages. Each pair names how many test files pay for it and the import that brings the most, and `--format json` lists every pair as `pairs`. In the API, `distillScope` takes `packagesOf`, which names each file's package.
