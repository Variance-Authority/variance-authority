---
"@variance-authority/sense": patch
---

A Java or Kotlin file in main code no longer depends on files in test roots through a package: a wildcard import, `import org.vendor.web.*;`, and the own package every Kotlin file reads land only on the package's files in main roots, and a main file's name that is no file no longer reaches the Kotlin files of its package in test roots. A build never puts a test root on main code's classpath, so a main Kotlin file no longer lists its package's tests as files it imports, and a test stub of a library package no longer shows up in `ask discover --to` and `ask uses` as imported by main code. A test file still reaches every root. Stored records are read again, so an unchanged file gets the new answer too.
