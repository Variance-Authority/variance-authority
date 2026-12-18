# From a repeat to a faster program

Read this when somebody asks for code to run faster, or when a story listed work
that looks needless. A test's [story](story.md) counts what code did and has no times,
so it says where to look. Whether a change made anything faster is a measurement.

| You need to know | Use | It cannot tell you |
|---|---|---|
| Which work is done again, or outgrows its input | `variance story --repeats`, `--growth`, `--amplifiers` | what any of it costs |
| Which test, or which line of it, is slow | `variance ask slowest-tests` ([orient](orient.md#slowest-tests)); then `variance story` on that test, which prints a time for each line while no story of it is recorded | which function under that line holds the time |
| Which function holds the CPU time | `node --cpu-prof` | why that function is slow, or how the time grows |
| Whether a change is faster | two builds, timed in turn, beside a control | which part of the change did it |
| Why one function is slow when its work is right | `node --trace-deopt`, then a benchmark of that function | whether it matters to the program |

The commands are for code that runs in Node, and were run on Node 22, 24 and 26.
`d8`, V8's own shell, is needed only to rule Node out. Compare the time that passed
with the CPU time first (`time node bench.mjs`): a profile shows waiting as `(idle)`
and another process as one call, such as `spawnSync`. Profile that process itself,
and for a request to a running application read [its story](live-run.md), which has
a time at each step. Code that ran in a page is not covered here: the browser's own
profiler answers for it.

## The steps

1. **Find a place.** `variance story --growth` over tests that hand the code lists of
   different lengths, `--amplifiers` over a test whose loop makes the call
   nine times or more, or one recorded at three sizes or more, or `--repeats` on one test. With a slow test, use the
   second row of the table; with a slow command and no place, profile first.
   An `--amplifiers` row marked `unproven` names a test to scale: run it at three
   sizes or more (`it.each([n, 2 * n, 4 * n])` over the input that drives the
   calls), record that test alone and read `--amplifiers` again before you time
   anything. Keep the scaled test only if it then guards the fix. A row with no
   `scale` line needs no such step: ordinary runs already gave it sizes.
2. **Time it at the size real use has**, before any edit. Write a small file that
   builds the input, does the work 12 times in one process and prints the first
   and the fastest turn. A command that does the work once pays the first, so
   report that one for it. Build the input from the test the row names: it has to reach the lines
   the row names.
3. **Time it at twice that size, and twice again.** Work that follows its input
   doubles; a loop inside a loop takes four times as long. Stop here when the
   time at the real size is too small for anybody to notice, and say so.
4. **Profile it**, to see that the time is in the place you are about to change:

   ```bash
   node --cpu-prof --cpu-prof-dir=prof bench.mjs
   ```

   The `.cpuprofile` is JSON. `samples` names the node that was running and
   `timeDeltas` the microseconds before each sample; `nodes` hold a `callFrame` and
   the ids of their `children`. Add the time up by function, then for a function at
   the top add it up by caller: a helper is usually slow because of who calls it
   so often, and the caller is what changes.
5. **Name the tests that stand on the code**, with
   `variance covering --file <path> --function <name>` ([covering](covering.md)). Change
   one thing, keep the build from before, and run those tests before you time
   anything. An optimisation usually breaks an edge, such as a tie or an empty
   list, that a large benchmark input does not hold.
6. **Compare the two builds** as the next section says.
7. **Hold it.** Ask the story again: the row is gone, or its count fell. A test that
   keeps the gain asserts a count, such as how often a file was opened, never a
   time, which fails on a busy machine.

## Compare two builds

- **Three arms:** before, after, and a control that is the before build again.
  The control shows how far the same code moves by itself.
- **A fresh process for each reading, in turn**, with the order reversed every other
  round, at least five rounds. Timing all of one build first hands the other a
  warmer, busier machine.
- **Compare the fastest reading of each arm.** Other work on the machine only adds
  time, so the smallest reading holds the least of it. Garbage the change makes is collected on some turns only,
  which the smallest skips: look at the middle reading and the peak memory as
  well, and report one that disagrees.
- **Write the load average beside the figures** (`uptime`). Above the number of cores,
  run it again later.
- **Compare the two outputs**, byte for byte, on the same input. A faster answer that
  differs is a different answer.

It is faster when the tests pass, the output is the same and the gap is well beyond the one
between before and control. A gap the control also shows is no result: report
"not measurable" and keep the simpler code.

## What hides the answer

- **An input that never reaches the slow lines.** Both builds then take the same time.
- **One kind of input.** A line that is fast alone can be slow in an application, where
  it has met many shapes of object. Run other work through the
  same code first, then time it. In Immer 11.2.15 an edit of one row in 1,000
  with numeric ids took 1.2 µs alone and 64 µs after ten other shapes of object
  on Node 24 and 26, and 64 µs both ways on Node 22: measure on the version you run.
- **One kind of key or size.** Time the cases the change was not made for as well, and
  report the slower ones beside the gain.
- **A fixed cost around the work.** Where starting the process or a test runner is most of
  the time, time the function alone, then time the whole command too and report
  both: a function ten times faster can leave the command where it was.
- **A result nothing uses.** The compiler can drop work whose result is never read. Print
  or add up something from it.
- **The recorder.** Never time a run that records: probes cost more than most of the
  code they watch.

When the count of work is right and one function is still slow, ask V8 what it gave up:

```bash
node --trace-deopt bench.mjs
```

A few lines at the start are normal. The same function listed again and again, with
its `reason`, is worth reading. Silence settles nothing: the flag did not name the
Immer line above. Timing the function on one changed input at a time did.

## One change, start to end

`--growth` over the tests of a visual comparison put this first, before the fix:

```text
  beyond 64  12 items 111 visits, 10 items 39 visits  packages/core/src/attribute/subject-pieces.ts:105-107  piecesOf
```

The lines compared every subject with every other that shares a part with it. The
first benchmark gave subjects that share nothing, and both builds took the same
time: it never reached those lines. With subjects that share parts, as in the test
the row names, a profile of 2,000 of them put 1,870 of about 2,300 ms in `piecesOf`. The fix starts each
subject from the part fewest others have. Fastest of five rounds, Node 26, a load
under 6 on 16 cores:

| subjects | before | after | control |
|---|--:|--:|--:|
| 1,000 | 34.2 ms | 5.2 ms | 33.9 ms |
| 2,000 | 140 ms | 10.8 ms | 134 ms |
| 4,000 | 634 ms | 22.2 ms | 645 ms |

Before, twice the subjects took over four times as long; after, twice. The two
outputs are identical, and the control moved by 5% at most. The case the fix was not
made for got slower, and its pull request says so: 2,000 stories in groups that
render alike went from 100 ms to 138.
