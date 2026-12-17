---
'@variance-authority/distill': minor
'@variance-authority/sense': minor
'@variance-authority/cli': minor
---

`variance distill` over many test files now also says which packages load the most code no test enters from which other packages. Each pair names how many test files pay for it and the import that brings the most, also when that import stays inside one package and the crossing is behind it, and `--format json` lists every pair as `pairs`. In the API, `distillScope` takes the checkout's `root`, where it reads the packages' manifests.
