---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

A run over edits you have not committed is kept in a recording of its own, beside
the recording of the runs at commits. `variance select` compares every change
with the commit, then leaves out the tests that passed over the same edits and
names the ones that failed or did not finish. It answers without starting Node.

`variance covering` no longer says a line is the same in a text git writes no
line for, such as one holding a NUL. It says that this is not known.
