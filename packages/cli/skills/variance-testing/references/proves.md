# What `variance proves` breaks, and what its rows say

[The steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken) say
what to do with an answer. This page says how each break is made and run, and
what each label of a row means.

## How the breaks run

With `<command>` the command that runs the tests of that file, it breaks each
region the record says a test of the file entered, and does not already answer,
every way its kind allows:
a function returns nothing; a branch is skipped, and taken always, its
condition made `true` or `false`; a continuation or handler is skipped. Each
condition, operator and value of a function's own code is broken on its own
too, a fine break: a condition negated, `&&` and `||` swapped, a comparison at
its edge, a number bumped, a call statement or an object's property removed.
`--name <name>` asks one test of the file, and `--source <path>` breaks only the
regions of one source file; the two compose. Under Vitest the breaks share a few
runs: the file is served with each break behind a switch of its own, its tests
are split across as many runs as go at once, and each test that entered a
break is repeated in its run once per break its attempt with nothing broken
reached, with that switch on alone, then once more with nothing broken. A break
those runs cannot judge gets a run of its own, fewest other tests first, up to
20 breaks: one reached as its module loads, in a hook outside any test or in a
process the test starts, one
whose test failed or was skipped with nothing broken or ended its last attempt
otherwise than its first, one its test did not reach with the switch on, every
break entered by a test running `concurrent`, expected to fail, or repeated or
retried by the project, and every break under a runner without that seam. A
shared run that goes quiet under a break, or exits under it on its own as a worker
out of memory does, leaves that break to a run of its own, and the breaks it
had not reached go to another shared run; one stopped at its whole deadline
does neither. A fine break those runs judged some of its tests in answers with
those, and counts each other judged test as not judged; one they judged no
test of says so. One they could not judge at all gets a run of its own after
the regions' breaks, unless its switch cannot go in, which leaves it not broken.
That run sees its function entered, not the break reached, so a test that
passes there with its function entered reads `not judged`, one that never
entered it reads `not reached`, and only a stop gives a verdict. A fine break a
shared run went quiet or exited under was reached there, so a pass in its run
of its own reads as a region's does. Under a runner without the seam a line under the rows counts the
fine breaks not tried. A run of its own serves every
test that entered the region, and four such runs go at once, so the asked
tests must be safe to run in parallel from one directory: the run with nothing
broken goes as wide, and a test that stops in only some of its copies is left
out, since its stop on a break could be the copies colliding. The break is served
to the processes the command starts, so `variance` writes no file of the
checkout, and the command records to a scratch directory, so the record stays
as it was; what the command itself writes in the checkout stays there. Each run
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
where no function holds the region, so each test fails inside its own run. A test that still passes,
because it expects a throw or the code it calls catches one, leaves the canary
saying nothing: no survivor is vouched for, and every break is judged all the
same. So does a canary run that could not start, whose files no process read, or that
ran to its deadline, and the answer says so under its rows.

## What each row says

Each row is one break of a region, named by the break and labelled `verified`:
how many of the tests that entered it proved the break, and the names of those
that survived it. A region entered only by tests whose last recorded attempt passed
with no `expect` assertion counted is one row labelled `predicted`, `no expect
ran on its tests' last pass, so nothing proves it`, and none of its breaks is run: no
`expect` ran on that pass, and the record cannot say whether a break would make
the test crash, or reach an `expect` the pass did not, in a branch, a loop, a
`catch` or a callback, and fail it. So the row is predicted, not verified.
The count is of `expect` calls alone, so a test that checks with
`node:assert` or a helper that throws counts none and is predicted too; its
check failing is the crash the label leaves open, so the row says no break was
tried, not that the test checks nothing. A test the record kept no attempt
of, or whose last attempt passed with no count, from a runner that counts none
or a record made before it did, leaves every region it entered to be broken,
and a line under the rows counts those tests: Vitest and Rstest count every
attempt and Jest a passed one, but none counts a case run `concurrent`, nor
Rstest one that took its context's `expect`. A test predicts nothing until it is
recorded again when its file or a file it ran under has changed since, or a
module it loaded has changed in a region it entered or that no test entered.
`Survived` is a test that
passed with the region broken: its assertions read nothing that region does, or
accept what its break gives as well, as `not.toBe(2)` accepts `undefined`, or
the break changes nothing the test can see, as when the code is equivalent to
its break. The run cannot tell those apart, so read the region before you write
the assertion. `Proven` is a test that failed on its own side, whatever its
error is called: in the asked test file, in a helper the record does not
probe, or in a library alone, as a property runner that throws a plain `Error`
when its check fails. A check read what the break changed. `Noticed by code` is
a test that failed in a file the record probes, as the source crashing on what
the break gave, the asked file or one it hands its result to: the break was
felt, but no check names it. A helper the record probes reads so too, since
the record cannot tell it from source. `Failed
with no error named` is a test that failed where its runner named no error,
as a process exit or any failure under Jest and Playwright, which hand over
none: nothing says what stopped it, so no row reads proven there. After each
count the row says how those tests stopped, where its run's record says:
`at <path:line>` is the nearest line of the checkout the failure stopped at;
`timed out` is the runner's own limit, from a runner that records a limit
apart from a failure, Playwright among them; under the others a limit reads as
the line its error names. `Not reached` is a
test that passed the break without its run entering the region: that run did
not exercise it, so the pass says nothing about the test's assertions. `Not
judged` is a run that left no record of how the test ended, or a pass that
entered the function in the run of its own of a fine break the shared runs
left unjudged, which never shows the break reached. `Hung` is a break
that kept the test going past its deadline, so it was stopped after it read
the broken file: neither a pass nor a failure. Where the test repeats in a run
its file's tests share, the deadline is three times its own attempt with
nothing broken and at least a quarter of a second, so a test of one second may
take two under a break but not five; in a run of its own, and for a break that
never yields to the runner in a shared run, it is five times the whole unbroken
run and at least two seconds. `not broken` names why a region was left alone: its source
changed since the recording, the record holds no one region at its lines, or no
process the command started read the file, which happens when a bundler or the
browser reads it rather than Node. The breaks past the cap are counted on a
line of their own. A break no test of the file proved is one the file does
not protect; it is the file's answer, so a test of another file may.
