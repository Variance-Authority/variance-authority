---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

When a checkout moves to a newer mainline record, a test file you ran only in
part keeps your rows for the tests you ran and takes the mainline's for the
others, with the mainline's date. A file that an earlier run of yours finished,
and that still counts, stays yours whole. The move used to drop the others, so
`covering` no longer named a test that the mainline had recorded and your run
had left out.
