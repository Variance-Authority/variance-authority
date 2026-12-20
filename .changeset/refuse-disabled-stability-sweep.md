---
"@variance-authority/cli": patch
---

`variance run --flakes` and the programmatic `run()` report a configuration error when `alone.limit: 0` disables the second reading, before collection or history recording.
