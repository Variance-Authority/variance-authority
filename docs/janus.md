# Janus: the old tests on the new code

A change that edits code and its tests together can go green because the tests
were rewritten to agree with the code. That run proves the two sides agree. It
does not prove the old behaviour survived. Janus holds one side still: it runs
the tests as they stood **before** the change on the code as it stands
**after** it, one face on each side of the change. Reach for it on a pull
request whose diff edits a test together with the code it tests.

## A green branch that broke what the old test pinned

Take a basket whose empty total was `0`. A change makes it `undefined`, and
edits the test to expect `undefined`. On the branch the suite is green. Roll the
test file back to `origin/main` and run it on the changed code:

```bash
variance janus --since origin/main --file src/price.test.js -- node --test src/price.test.js
```

```text
✖ an empty basket costs nothing (0.490292ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  undefined !== 0
```

The runner's summary lines are cut here.

The command exits `1`, as `node --test` did. The run cannot tell a broken
behaviour from a deliberate one, so the decision stays with you: either the
change has a defect, or the change was meant and the pull request should say so.

## The old side is served in place

The obvious way to run old tests is a second checkout at the base. On a large
repository that is a second tree, its own install and minutes before the first
test runs. Checking the old files out over your own and restoring them later is
worse: it rewrites files a person or an editor is reading, and a killed run
leaves them at the base.

Janus writes nothing to the checkout. Each file you name is served as the merge
base had it to every Node process the command starts, as they read and import
it: at its old text, or hidden if the change added it. Every other file is the
checkout's, so the run starts as fast as the command does, and the runner's
output and exit pass through, except for the one failure below.

## A run must prove it ran the old side

Serving a file is not running it. A runner that reads files below Node's file
system and module loader sees the new text, and its green would claim
something false. So Janus counts which served files a process actually read,
and fails, even when the command passed, if a file served at its old text was
never read. That failure
is not a test's: it starts `Not the base's run` and names each unread file.
Jest, Vitest, Playwright Test and `node:test` read test files through Node,
and run the old text. Jest 30 and Vitest on Vite 8 resolve imports below Node,
so under them a module the change deleted fails as unread, and one it added
stays visible. Rspack, under Rstest, and Rolldown, under `vite build`, read
source themselves, so the recording hands them the old text: the
`withTestSelection` loader under Rstest, and the `testSelectionProbes` plugin
under `vite build`. Without it every such run fails as unread. Under Rstest, a
file the change added that the build resolves, of any kind, stops the run with
its name, and Rstest's build cache is off for the run: it would neither keep a module built from
an old text nor hand back one it holds in place of the served text.
An app that Rspack builds through `testSelectionRule`, such as an Rsbuild
app or a Storybook preview, is not served yet: its run fails as unread.

## Next to mutation testing

Mutation testing, as Stryker and PIT run it, plants a fault in the code and asks
whether the tests notice. Janus plants nothing: the change itself is the
candidate fault, and the tests from before it are the judges. It answers one
change at a time, at the cost of one test run.

[`janus` in the CLI reference](cli-reference.md#janus-the-old-tests-on-the-new-code)
covers deleted and added files, which runners read the old text, the cache to
turn off, and what it refuses.
