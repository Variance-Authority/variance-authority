---
'@variance-authority/sense': minor
'@variance-authority/cli': minor
---

`variance select` no longer skips a test whose code runs in a Node program it starts

A test that starts a Node program, such as your own command line, runs on every change
until a `/// <depends path="…" />` names that program, in the module that starts it or in
the test. The output names the test, the module and the line to add. Once it is there, a
change to the program or to a module it loads runs the test, and any other change skips it.
For a program that selection does not read, such as inline code, name the files it loads:
the output then says which tests are skipped on those lines alone.

The first selection from a record made before this release runs every test file once,
because that record does not say what a test started. pytest, Cargo, the JVM and journey
files cannot say it, and one line of the output says so.
