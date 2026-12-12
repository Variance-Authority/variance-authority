---
"@variance-authority/sense": patch
---

A Java or Kotlin import in main code whose only files named for the class sit in test roots no longer lands on them: its import now reaches no file in the workspace, as an import of a name the workspace does not declare does. A build never puts a test root on main code's classpath. A test stub of a library type no longer shows up in `ask discover --to` and `ask uses` as a hub that main code imports. A test file still lands on the stub, since a test may depend on another module's tests. A test root is a folder named `test` or `tests`, so a source set named otherwise, such as `src/integrationTest` or `src/androidTest`, counts as main code. A wildcard import, and a Kotlin name found in a file of its package not named for it, keep their old answer. Records stored by an earlier release are read again, so an unchanged file gets the new answer too.
