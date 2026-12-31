---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`variance coverage --at-load` lists what modules call, construct and extend while they load, with how many test files ran each before their first test. What only a setup file loaded is listed apart, and a use an expression may have passed over is marked `maybe`. A type assertion inside an optional chain, as in `v?.items!.get()?.x`, is recorded as the same code without it is. A route path read through `import paths = require('./paths')` is followed to its constant.
