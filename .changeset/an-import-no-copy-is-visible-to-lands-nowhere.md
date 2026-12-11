---
"@variance-authority/sense": patch
---

A Java or Kotlin import whose only copies sit in other modules' test roots no longer lands on them. Main code compiles such a name against a jar, so its import now reaches no file in the workspace, as any import of a name from outside it does. A test stub of a library type no longer shows up in `ask discover --to` and `ask uses` as a hub that main code imports. A test file of the stub's own module still lands on it. Records stored by an earlier release are read again, so an unchanged file gets the new answer too.
