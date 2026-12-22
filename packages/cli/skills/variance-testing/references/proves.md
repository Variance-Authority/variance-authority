# What `variance proves` breaks, and what its rows say

[The steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken) say
what to do with an answer. This page says how each break is made and run, and
what each label of a row means.

## How the breaks run

`proves` plans breaks from the suites that recorded coverage and lists suites
that recorded cases without coverage. Baseline and break runs use the readable
suite records they produce.

Give `proves` the command that runs the tests of the file. It breaks the
supported regions the recorded tests entered. A function returns nothing. One
break skips a branch. Another takes it every time by setting its condition to
`true` or `false`. A continuation or handler is skipped. Each
condition, operator and value of a function's own code is broken on its own
too, a fine break: a condition negated, `&&` and `||` swapped, a comparison at
its edge, a number bumped, a call statement, an object's property or an array's
entry removed. A table of five entries in a function is five breaks, so its rows
name the entries no test notices. An array that is itself an entry, such as
one row of the table, is removed only whole, a destructuring pattern has no
entries, and a table outside every function or in a parameter's default is not
broken. Neither is an array handed to a call on `import.meta`, such as
`import.meta.glob([…])`, which the bundler reads as text.
An `always taken` break considers the cases that took the branch and those that
entered the nearest enclosing region with a unique match in the recording.
This includes cases that reached the condition and took the other side.
`--name <name>` asks one test of the file, and `--source <path>` breaks only the
regions of one source file; `--function <name>` breaks only one function, or the functions inside a scope as `covering --function` reads it, and gives that function the whole cap of 20; the three compose. Under Vitest and Jest the breaks share a few
runs: the file is served with each break behind a switch of its own, its tests
are split across as many runs as go at once, and each candidate test is
repeated in its run once per break its attempt with nothing broken reached, with that switch on alone, and once more with nothing broken after
each group of those and after the last. A break
those runs cannot judge gets a run of its own, fewest other tests first, up to
20 breaks: one reached as its module loads, in a hook outside any test or in a
process the test starts, one
whose test failed or was skipped with nothing broken, one whose group
has an attempt with nothing broken on either side that ended otherwise than
the first, one its test did not reach with the switch on, every
break entered by a test running `concurrent`, running twice under one full
name, expected to fail, or repeated or
retried by the project, and every break under a runner without that seam. A
shared run that goes quiet under a break, or exits under it on its own as a worker
out of memory does, leaves that break to a run of its own, and the breaks it
had tried since its last attempt with nothing broken, or had not reached, go to
another shared run; one stopped at its whole deadline
does neither. A fine break those runs judged some of its tests in answers with
those, and counts each other judged test as not judged; one they judged no
test of says so. One they could not judge at all gets a run of its own after
the regions' breaks, unless its switch cannot go in, which leaves it not broken.
That run sees its function entered, not the break reached, so a test that
passes there reads `not judged`, and only a stop gives a verdict. A fine break a
shared run went quiet or exited under was reached there, so a pass in its run
of its own reads as a region's does. Under a runner without the seam a line under the rows counts the
fine breaks not tried. A run of its own serves the break under the same command
and reads what happened to that break's candidate tests. Up to four such runs go
at once, and the run with nothing broken goes as wide. Runs at once can collide, as a Playwright
`webServer` on a fixed port or one build folder does, and a test that stops
there leaves the same record as one that stops by itself. So where any asked test
stops, or leaves no record, in some copy, the run with nothing broken goes once
more, alone. When that run keeps more tests, every run of the ask goes one at a
time, and so does a later ask that reuses its answer: it costs time and asks
nothing of the configuration. When it keeps no more, those tests are left out.
Runs can also collide and still pass, when a test asks a server that another run
started. So a test judges a break only when it entered the region in the text its
own run was served. Any other end may be about another run's text and judges
nothing. A test that runs the region in its own process and also
uses a server or a build folder that another run can hold or overwrite can
still be judged wrongly: it may end as that run's break decides. Give such a test
a free port and a folder of its own, or check its row by hand. A break that none of its tests judged goes once more,
alone, after the others, which costs at most one more run of it; the first line
counts such a break once. Where one test judged it and another did not, the
other reads `not judged`, and the next ask asks it alone of the two. `Not judged`
is never kept, so each later ask pays for those runs again. From a run alone a
stop also counts when a hook, the file's load or another test of the file ran
the region: nothing but the break changed since the test passed, unless another
program took its port after an earlier ask kept that pass. A pass there
still judges nothing, since a server that was up before the ask may have
answered it. Under Jest, a failure that a run wrote before it was killed at its
deadline leaves no record of the region; it counts from a run alone too. A break
that fails the file before any test of it starts, in a run that ends in time,
reads `not judged`. The break is served
to the processes the command starts, so `variance` writes no file of the
checkout, and the command records to a scratch directory, so the record stays
as it was; what the command itself writes in the checkout stays there. A
TypeScript file is served with `// @ts-nocheck` on a line of its own in front of
its code, after a hashbang, so a runner that type-checks what it loads, as
ts-jest does with its diagnostics on, runs a break rather than failing the test
file on it; a stop in that file names the line the checkout holds. A break can
also change a type a test file infers from that code, so where the Jest
configuration names ts-jest as the transformer, these runs turn its diagnostics
off. Each run
is judged by the record it leaves of how each test ended, in a scratch record
directory of its own, never by the command's exit code, so the command is one
that records, such as the runner under `variance`. A test that stops with
nothing broken, or leaves no record of how it ended, is left out with why; when
a region is to be broken, the ask is refused when none is left to judge, in a
checkout whose `variance.config.json` names a `cacheRoot`, which the runs would
record into, and on Windows, where a run stopped leaves what it started running.
The command is the asker's: one that runs more than the asked tests judges
every break by those tests too. Before the breaks that get a run of their
own, one run serves every file a break is planned in with a throw first thing
in the function around each region a break is planned in, or in the module
where no function holds the region. Where the runner records cases one by
one, a function entered while the test file loads, such as from a `describe`
body, does not throw then, so the file still loads; each case that met no
throw of its own fails at its end instead. Check that the intended tests fail.
A test can pass because it expects a throw or the code it calls catches
one. The canary is also inconclusive if it cannot start, no process
reads the files or the run is still going after ten minutes, the bound the
unbroken run has. Check the message below the rows.
The command still judges individual breaks, but a survivor needs
independent verification in these cases. A server that was up before the
ask, as under Playwright's `reuseExistingServer`, keeps a test that reaches the
code only through it from its run's own text. Each row then says that no process read the file, or counts its tests
`not judged`, and the message says that the canary's run left no record that
they ran over its text: stop the server and ask again.

An unbroken Rust row names the recorded cases it could not judge. If the row
counts more cases than it names, use `covering` on the same region to find them.
To check a Rust break, apply the edit in a clean checkout and replay it under
the original runner. For a Cargo libtest case, keep the original Cargo build
options and select the case's package and target, such as `--lib` or
`--test <target>`. Put the recorded case name before `-- --exact`. Include the
other covering cases when checking whether the break survives.

## Read a break across test layers

Run `variance grow --file <folder>` after asking `proves` for the relevant test
files. The function's break rows compare the same edit across declared suite
kinds. A break reads **redundant** when two kinds prove it, **held** when one
kind proves it and the others were judged without proving it, and **gap**
when all reaching candidates were judged and none proves it. When missing
or conflicting verdicts could change the result, it reads **unknown**.

Only fine breaks can supply a proof. A whole-region break can have a gap and
nonzero exposure. Exposure counts distinct test files that stop under a break,
including a file that crashes. Two stopping cases in the same file count once.
A reaching file only ran the recorded region. When cases lack an agreed
verdict, the exposure count says how many files stopped so far. The answer
shares its break detail limit across the listed functions. Increase
`--limit` to see more break rows.

The follow-up query names the case and source file. Supply the runner that
records the test. If more than one suite records the same case, ask from a
checkout whose record holds one suite for it. To ask about a case that may
have reached a forced condition, use a recording where a case of that file
took the branch. Ask about the whole file so that case can plan the break.

Earlier verdicts without suite and case attribution still count toward a
function's unlayered strength. The first matching `proves` ask can rerun those
breaks to capture the attribution.

## What each row says

Each row names one break and shows how many of its candidate tests failed or
proved it, along with the first names of those that survived. A passing candidate
reads `not reached` when its attempt with nothing broken entered the region
around the break and missed the break itself. Which
failure count the row shows depends on what the break changes.

Below the rows, `Tests that survived a break` names every survivor once:
`2/3  test/a.test.ts  cart > adds an item` survived two of the three breaks
that judged it. The line holds the test file from the repository root and the
test's name as its runner gives it. Vitest and Rstest join the describes and
the case with ` > `; Jest joins them with a space. Copy the file and name from
that line to name a weak test.

The break of a whole region, `returns nothing`, `skipped` or `always taken`,
counts the tests that `failed`, wherever they stopped, as
`1/1 failed: 1 at <path:line>`. Such a test needs the region to run. Almost any use of
a function fails once it returns `undefined`, so the failure does not say that
a check reads what the region works out: the same test can pass with the
function's `&&` made `||`. Look for that in the fine breaks of the same lines.
A function with no fine break has no row that can read proven.

When a row swaps a logical operator, it gives the expression before and after
as quoted strings. Use the full replacement to replay the break. For the first
`&&` in `a && b && c`, replacing `a && b` with `(a || b)` preserves the
grouping the break ran. The column still locates the operator. If a test reads
source text from a runtime error, apply the replacement directly and run the test
to check its verdict.

A fine break changes one condition, operator, value, call, property or array
entry and leaves the rest of the region working, so only its row counts the tests that
proved it. Vitest tries fine breaks, and so does Jest with jest-circus, its default runner:
under Rstest and Playwright no row reads proven. The same verdict rules apply
to a test that checks by throwing and a test that calls `expect`.

`Survived` is a test that
passed with the region broken: its assertions read nothing that region does, or
accept what its break gives as well, as `not.toBe(2)` accepts `undefined`, or
the break changes nothing the test can see, as when the code is equivalent to
its break. The run cannot tell those apart, so read the region before you write
the assertion. `Proven` is a test whose check rejected what the break changed:
it failed on its own side, in the asked test file, in a helper the record does
not probe, or in a library alone, as a property runner that throws a plain
`Error` when its check fails. A crash that a library wraps in its own `Error`
reads so too. `Noticed by code` is a test that code stopped
before a check did: the break was felt, but no check names it. Either a line
could not run on what the break gave, wherever it is, and the
language threw a `TypeError`, `SyntaxError`, `ReferenceError` or `RangeError`;
or the test failed in a file the record probes, the asked file or one it hands
its result to. A matcher or a helper that throws a `TypeError` itself reads so
too, and so does a helper the record probes, which it cannot tell from source.
When the row names a line of the test that only uses the value, check the value
before that line. `Failed with no error named` is a test that failed under a fine break where its runner
named no error, as a process exit: nothing says what stopped it. After each
count the row says how those tests stopped, where its run's record says:
`at <path:line>` is the nearest line of the checkout the failure stopped at;
`timed out` is the runner's own limit, from a runner that records a limit
apart from a failure, Playwright among them; under the others a limit reads as
the line its error names. `Not reached` is a
test whose attempt with nothing broken, in a run many tests share, never came to
the break: it was not tried on that test, so the row says nothing about the
test's assertions. It is wrong for a test that asks a server another run holds:
the region ran in that server, not in the test's own run. Tests of
one full name in a file, and one test that two projects run, answer as one test:
it failed when any of them did, and it survived only when each is known to have
passed. Jest's report does not say which of them it failed, so one that ran to
its end reads `not judged` there, and with nothing broken it counts as passing
only when the whole command exits 0; give each test its own name, or ask with a
command that runs one project. `Not
judged` is a run that left no record of how the test ended, a test that did not
enter the region in its own run's text of the file, or a pass in the run of its
own of a fine break the shared runs left unjudged, which never shows the break
reached. `Hung` is a break
that kept the test going past its deadline, so it was stopped after it read
the broken file: neither a pass nor a failure. It is not kept, so the next ask
tries it again. Beside other runs the test may have waited on another run's
server: ask about that one function with `--function` to tell. Where the test
repeats in a run its file's tests share, the deadline is three times its own attempt with
nothing broken and at least a quarter of a second, so a test of one second may
take two under a break but not five; in a run of its own, and for a break that
never yields to the runner in a shared run, it is five times the slower of the
whole unbroken run and the canary's, and at least two seconds: the canary is
the first run on changed text, so it pays the start-up and transform a run of
its own pays, which the unbroken run did not. `not broken` names why a region was left alone: its source
changed since the recording, the record holds no one region at its lines, no
process the command started read the file, which happens when a bundler or the
browser reads it rather than Node or when a server was already up. The breaks past the cap are counted on a
line of their own.

Treat a `survived` row as a candidate only when the canary worked, the
test reached the break and the run recorded a pass. Check that the break
changes behavior a caller can observe. Before concluding that the file
misses it, check the other tests' outcomes too. A missing verdict, a timeout
or a break no test reached leaves the question open. A test in another
file can still detect the change.

## Close a survivor

Read the break before you write an assertion. Once you know the break changes
a required outcome, [choose the test boundary](writing.md#choose-the-test-boundary).
Use `covering --line` to find the file at that boundary whose cases run the
deciding line and can observe what the break changes. When more than one file
could qualify, use `--hops` to order the files. Read their stories in that
order to find the nearest file with cases that exercise the changed outcome.
Within that file choose the case whose recorded path best matches the break.
Extend an outer test for an outcome that only its boundary can observe.

Run and record the new check with the source intact. Ask `proves` for that file
with `--name <full case name>` and read that case's verdict for the same break.
Look for `proven` on a fine break, or find the failing assertion under the
exact edit when the runner cannot judge the fine break.
After a hand edit, [restore the source and record it again](../SKILL.md#see-which-regions-a-test-would-not-notice-broken).
For the break of a whole region, read where the test failed and check that
the assertion sees the required outcome. Before relaxing an outer assertion
that checks the same outcome, confirm the nearer check catches the break.
