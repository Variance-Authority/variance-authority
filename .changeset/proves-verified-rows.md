---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` breaks every region its tests entered, however they check: a test that judges by throwing, with no `expect` called, is judged by what each break makes it do, and reads proven where it throws an `AssertionError` in the asked test file, as `node:assert` does; one thrown in a helper reads noticed. The line naming the tests no break could judge now reads `Tests left out of every break:`. A Jest case declared `test.concurrent` is recorded with no assertion count, since Jest counts it on the one `expect` the cases beside it share, and so gave it their count or none; inside a `describe`, such a case is now recorded under its full name, as Jest reports it, where it was recorded under its own name alone.
