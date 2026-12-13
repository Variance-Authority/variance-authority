---
"@variance-authority/sense": patch
---

A Java or Kotlin wildcard import in main code, `import org.vendor.web.*;`, no longer lands on the files of its package that sit in test roots, and neither does a main file's name that is no file, which reaches the Kotlin files of its package. A build never puts a test root on main code's classpath, so a test stub of a library package no longer shows up in `ask discover --to` and `ask uses` as a file main code imports. A test file still reaches every root. Records stored by an earlier release are read again, so an unchanged file gets the new answer too.
