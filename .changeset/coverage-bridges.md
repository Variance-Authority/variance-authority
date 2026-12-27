---
"@variance-authority/cli": minor
"@variance-authority/help": minor
"@variance-authority/sense": minor
---

`variance coverage --bridges` names the files that recorded calls fan into and
out of: two or more files call in, and the calls go on into two or more others.
Files with code of their own are one list. Barrels are the other: a barrel runs
nothing when a call goes through it, so it is found by following each recorded
call's import to the function it names. Each file shows its callers, the files
they reached, how many of the possible pairs were crossed, and the cases that
crossed it. A file with code also shows how many values it exports: one with
several can be split between them, and one with a single export holds everything
behind it. A file in neither list was not seen crossed, which does not prove
that nothing crosses it. The lists are read from the journeys `variance index`
prepares, and a suite with none is named with why.

Where nothing is recorded, `variance coverage` now also says how to make the
first recording, with the flag or without.

`@variance-authority/sense/coverage-count` exports `coverageBridges`, which
gives the same lists to a program.

`@variance-authority/help/tools` exports `notPrepared`, the sentence that says why
a suite's journeys cannot answer and which command prepares them.
