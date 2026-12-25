---
'@variance-authority/sense': minor
'@variance-authority/cli': minor
---

`variance select` runs a test for a change to a Node program it starts

A test that starts a Node program, such as your own command line, runs when that program or
a module it imports is edited, renamed or deleted. Nothing is declared: selection follows the
program's imports. Where it cannot read all the program loads, as for inline code, an
installed runner or a module loaded by a path built at run time, the output names the test it
left out, the module that starts the program, and the `/// <depends path="…" />` that
connects the test to its source. `--format json` holds every such program under `unfollowed`.

A renamed or deleted file is also traced to every other module that still imports it, and to
every `/// <depends>` that still names it, so their tests run.

The first selection from a record made before this release runs every test file once,
because that record does not say what a test started. For a JUnit suite, build the JVM
agent's jars again first: until then every selection runs all of its test files. pytest, Cargo, the JVM, journey files,
stories and tests that run in a page cannot say it, and one line of the output says so.
