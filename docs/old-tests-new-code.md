# Run the old tests on the new code

A change that rewrites code and its tests together can pass because the tests
were rewritten to agree with the code. `variance janus` answers a different
question than the green run: do the tests as they stood **before** the change
still pass on the code **after** it?

## A green branch that broke what the old test pinned

Take a basket whose empty total was `0`. A change makes it `undefined`, and
edits the test to expect `undefined`. On the branch the suite is green. Roll the
test file back to `main` and run it on the changed code:

```bash
variance janus --since main --file src/price.test.js -- node --test src/price.test.js
```

```text
✖ an empty basket costs nothing (0.490292ms)
ℹ tests 1
ℹ pass 0
ℹ fail 1
```

The command exits `1`, as `node --test` did. The failure is the answer: the
change broke the behaviour the old test pinned. Either that is a defect, or it
is the point of the change and belongs in the pull request's description.

## What the run is, and when it is not the base's

Each `--file` is served at its merge-base text to the Node processes the
command starts, and every other file is the checkout's; nothing in the checkout
is written. When no process read a file it was served, `janus` fails, even if
the command passed, rather than report a run that was not the base's.
[`janus` in the CLI reference](../packages/cli/README.md#janus-the-old-tests-on-the-new-code)
says how deleted and added files are served, which runners read the old text,
when to turn a runner's cache off, and what it refuses.
