---
"@variance-authority/sense": patch
---

A Jest recording keeps the name of the error each failed attempt stopped on, where Jest reports one apart from its message; Jest's other reporters find it on the first of a test's `failureDetails`. A `test.concurrent` case inside a `describe` is recorded under its full name, as Jest reports it.
