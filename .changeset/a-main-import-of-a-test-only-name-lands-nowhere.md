---
"@variance-authority/sense": patch
---

A Java or Kotlin import in main code whose only files named for the class sit in test roots no longer lands on them. A wildcard import, and a Kotlin name found in a file of its package not named for it, keep their old answer. Main code never compiles against a test root, so it gets such a name from a jar, and its import now reaches no file in the workspace, as any import of a name from outside it does. A test stub of a library type no longer shows up in `ask discover --to` and `ask uses` as a hub that main code imports. A test file still lands on the stub, since a test may depend on another module's tests. Records stored by an earlier release are read again, so an unchanged file gets the new answer too.
