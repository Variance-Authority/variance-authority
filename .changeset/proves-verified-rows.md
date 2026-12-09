---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` labels every broken row `verified:` before its count, as `verified: 1/1 proven: 1 at test/total.test.ts:5`, and breaks every region its tests entered, however they check: a test that judges by throwing, as `node:assert` and property checks do, with no `expect` called, is judged by what each break makes it do. The line naming the tests no break could judge now reads `Tests left out of every break:`. A Jest case declared `test.concurrent` is recorded with no assertion count, since Jest counts it on the one `expect` the cases beside it share, and so gave it their count or none; inside a `describe`, such a case is now recorded under its full name, as Jest reports it, where it was recorded under its own name alone.
