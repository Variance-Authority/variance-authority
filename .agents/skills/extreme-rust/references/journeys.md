# User journeys

A user journey, or journey here, starts when a person or agent acts and ends when they can act on the answer. Measure that interval. A kernel, a stage or a server-side timer is attribution inside it.

## Write the journey down first

```text
Actor and action:     developer saves one file, runs the affected tests
Starts / ends:        command entered / first useful line, and process exit
State before:         warm index at the parent commit, page cache warm, no daemon
Input that changed:   1 file, 3 regions
Repository:           paths, modules, records, bytes on disk
Machine:              cores, RAM, cgroup limit, endpoint scanner, other load
Budget:               first useful line, exit, peak memory
```

Take journeys from commands people already run. An operation nobody performs has no budget. Set the budget at the largest supported repository, not at the one on your disk, and multiply it by how often the command runs: an agent calls it in a loop.

## The hostile set

These are the states in which a fast command turns slow. Run every row that applies, not the one that improved. A change that wins one row and loses another has to report both.

| Journey | What it exposes |
| --- | --- |
| Nothing changed | the toll paid for existing: opening the index, listing the tree, starting the process |
| One file edited | whether work follows the edit or the repository |
| Edit, then the same command twice | whether the second run reuses the first or repeats it |
| Branch switch, or a pull of several hundred commits | bulk invalidation, and timestamps that changed while the bytes did not |
| Dependency install or lockfile edit | invalidation by facts outside the source tree |
| A file added where a lookup used to miss | cached absences |
| Edit to a hub everything imports | the longest postings, the deepest walk, the largest answer |
| 500-file diff, clustered and then scattered | overlap between audiences; file count alone predicts neither |
| First run on a fresh clone | build cost, and what CI pays when a cache is lost |
| Cold page cache | bytes and pages read, hidden on a warm laptop |
| Four copies at once, or beside a build | bandwidth, locks and memory shared with the neighbours |
| Restricted machine | few cores, small memory limit, a scanner that taxes every file open |
| Interrupted, then rerun | partial files, stale locks and recovery cost |

Restore the starting state before every repetition, as [measurement](measurement.md#where-the-elapsed-time-goes) explains.

## Separate the toll from the work

Subtract the unchanged run from the edited run. The difference estimates the work the edit caused; the remainder is a toll on every command. It is only an estimate, because an edit can also change what is cached, what runs in parallel and which stages run: confirm it with stage timings and work counters before choosing a target. When the unchanged run takes most of the time, a faster kernel for the edit cannot meet the target; the toll is the target. The spread between repeated runs has to be smaller than the difference you subtract. `docs/scale.md` has a measured case, where opening the index was more than half of an unchanged scan.

Every journey pays the toll, so look there first when it grows with the repository. It can stay linear when its constant is small enough to hold the budget at the largest supported size; say what that size is. [Scaling](measurement.md#scaling) shows how to prove which one you have.

## Judge the shape, not the average

Report each journey on its own line, with its worst input. Never average a cold build with a no-change run. Within a journey report the percentiles [measurement](measurement.md#benchmark-design) asks for, as far as the number of repetitions supports them, and the slowest named input. A synthetic corpus must contain the hostile shape: a corpus with no hub cannot show that a walk multiplies one, as `docs/context/journal/0075-distill-read-every-crossing-to-count-files.md` records.
