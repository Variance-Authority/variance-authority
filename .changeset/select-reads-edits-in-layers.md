---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

A run over edits you have not committed is kept in a recording of its own, beside
the recording of the runs at commits. `variance select` compares every change
with the commit, then leaves out the tests that passed over the same edits and
names the ones that failed or did not finish. It answers without starting Node.

The cache no longer holds the text of any file. `variance prune` removes the
`.texts` directories an earlier version left. `variance covering` says that a
line is not known when the only run that reached it was over a text that is gone.

`variance covering` no longer says a line is the same in a text git writes no
line for, such as one holding a NUL. It says that this is not known.
