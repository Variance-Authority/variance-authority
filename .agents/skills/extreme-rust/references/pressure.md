# Memory pressure

Memory is a time budget as well as a size. Past the limit the machine compresses, evicts file pages, swaps or kills, and a kernel that was fastest alone becomes the slowest process on the host.

## Set the budget from the journey

State one number per operation: the peak of the whole process tree, on the smallest supported machine, with the neighbours that journey runs beside. Write the formula before the code:

```text
peak = fixed + bytes/record × records held + workers × scratch + output in flight
     + old and new copy during every grow, sort, rebuild or rewrite
```

Each term needs a bound that does not mention the repository, or an explicit reason why it does. These terms escape most often:

- **The double copy.** Growing a full `Vec` or arena can hold both allocations while it copies. Count first and reserve exactly, or append fixed-size segments.
- **Everything in flight.** An unbounded channel holds whatever the producer outruns. Bound it in bytes, not items, when item sizes vary.
- **Scratch times workers.** A 40 MB scratch buffer is 640 MB at 16 workers. Cap workers by memory as well as cores.
- **The boundary.** Native bytes, their decoded copy and the host language's objects can be alive together. Hand over a count, a page or a borrowed buffer.
- **The object per event.** At hundreds of millions of events, one pointer each is gigabytes. Store no object, string or pointer per event.

## Measure the peak that ships

Read the peak as [measurement](measurement.md#memory) describes, on the shipped command with its real options. For a process tree, a Linux cgroup's `memory.peak` covers every member at once. On macOS `/usr/bin/time -l` does not add up processes that run together, so sample their footprints at the same moment and call the sum an estimate. The two numbers are not comparable: `memory.peak` includes page cache charged to the group, and a macOS footprint leaves out clean file-backed pages. A harness that leaves an option out measures a different program. A heap limit in a managed runtime does not bound native allocations or mappings.

Then remove the headroom:

1. Run unconstrained and record peak and wall time.
2. On Linux, run in a cgroup with `memory.max` at the budget, then at 75% and 50% of the unconstrained peak. Set `memory.swap.max` to 0, or record it: with swap, private pages can be written out; without it, the kernel reclaims file pages first and kills when that is not enough. In a run that reads many files, a lower limit may only reclaim cache, so read `memory.stat` too. Record wall time, major faults, `memory.events` and `memory.pressure`.
3. Run as many copies as the journey does, and compare the total with one copy multiplied. Shared file pages should not multiply; private pages will.
4. On macOS there is no equivalent per-process cap. Use a memory-limited Linux VM for the curve, and report the footprint and `vm_stat` compressor activity from the Mac.

Plot wall time against the limit. A gentle slope degrades; a cliff marks the working set. Report where the cliff is, because it decides which machines are supported.

## Lower the peak

Try these in order. All but the last remove or bound a term rather than shrinking it:

1. **Do not hold it.** Aggregate as records arrive when a fixed-size sufficient statistic answers the question. Check that the aggregate can be merged and does not need the whole set to be known first.
2. **Hold it once.** Collapse equal values to one copy and an ID. When it pays, and a measured case, are in `extreme-data-structures`' `references/sublinear.md`.
3. **Read what the answer needs.** Seek to a directory and a few blocks instead of loading the file. `docs/scale.md` has a measured case.
4. **Leave it file-backed.** Clean mapped pages can be dropped without writing. That moves the cost to a later fault, so measure the constrained run.
5. **Release at the stage boundary.** Drop the input before allocating the output, and check that the allocator returned the pages.
6. **Spill sorted runs and merge.** Bound the fan-in, count temporary disk at its peak, and clean up after interruption.
7. **Narrow the record.** Smaller integers and packed flags come last: they win a constant factor and leave the growth.

Partitioning is not free: each part repeats dictionaries, headers and shared values. Measure total bytes as well as peak.

A lower peak that adds passes can lose the journey. Report peak, wall time and bytes read together.
