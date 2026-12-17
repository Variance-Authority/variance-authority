---
"@variance-authority/tribunal": minor
"@variance-authority/report": minor
"@variance-authority/cli": minor
"@variance-authority/core": patch
---

A Tribunal draws the project's code map at `/map`, with its commit and the time of that commit. The mainline's CI publishes the map beside its record, to an `http` share: run `variance index` before `variance share --publish`. The page opens on the mainline whose build published last, whatever its name. A branch's build does not replace it. `variance view` draws with the same code, which is now `@variance-authority/report/map`.
