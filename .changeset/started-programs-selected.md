---
'@variance-authority/sense': minor
'@variance-authority/cli': minor
---

`variance select` no longer skips a test whose code runs in a Node program it starts

A test that starts a Node program, such as your own command line, runs on every change
until a `/// <depends path="…" />` names that program, in the module that starts it or in
the test. The output names the test, the module and the line to add. Once it is there, a
change to the program or to a module it loads runs the test, and any other change skips it.
A test that starts a program selection does not read, such as inline code, an installed
runner or a file that loads modules by a path built at run time, runs on every change, and
the output names that program.

The first selection from a record made before this release runs every test file once,
because that record does not say what a test started. For a JUnit suite, build the JVM
agent's jars again first: until then every selection runs all of its test files. pytest, Cargo, the JVM, journey files,
stories and tests that run in a page cannot say it, and one line of the output says so.
