# Evidence, not vibes

## Where the elapsed time goes

Time the real invocation and record stage start/end times on a common clock, process or worker identity, and work counts such as files inspected, entries resolved or bytes delivered. Record one unchanged run and the slow transition from an equivalent starting state. Repeating an incremental command on the state it just refreshed measures a different operation. If two workers run for 15 s and 13 s from the same start and the caller waits for both, eliminating the 15 s worker saves at most 2 s while the sibling remains on that schedule. Remeasure after removal because resource contention can change the schedule.

**A large system CPU total.** User and system seconds accumulate across threads and accounted-for children. System seconds measure execution in the kernel. Time asleep waiting for storage is a different quantity. Attribute events to the stage and process before inferring which calls to remove:

| Target | Observation to make on the slow transition |
| --- | --- |
| macOS | Take wall, user and system time with `/usr/bin/time -l`. In Instruments File Activity, inspect the parent and worker during the slow interval. Group repeated metadata queries and directory enumerations by path and caller. |
| Linux Arm CI | Where tracing is available, run `strace -f -c -e trace=%file,getdents64 -- <command> <args>` for aggregate counts including children. Use `-ff -o /tmp/walk.trace` in place of `-c` for separate per-process traces. Compare call counts on traced runs and wall time on ordinary runs. |
| Windows Intel CI | In a WPR File I/O recording, select the slow interval in WPA. Group file activity by process, operation and path. Compare directory enumeration and information queries with actual reads, including those issued by child processes. |

If calls grow with *all* files on a small edit, trace one path twice: who enumerated it, who queried it again, and which metadata field each consumer needed. Try passing the listing or metadata already obtained at the same snapshot. Count avoided calls and compare the resulting paths, types, missing entries and error handling with a fresh walk. A directory entry cannot establish every property a later stat checks. If repeat calls are genuinely needed, sweep bounded concurrency against single-worker wall time and call counts on the target filesystem.

**A small change triggers a whole fold or rebuild.** Find the first predicate that invalidated the previous result. Count inputs that changed, outputs that depend on them, and outputs actually recomputed. Re-derive just the facts the changed inputs can affect and carry the rest. When dependency attribution is too coarse, recheck the cheaper upstream facts for all candidates and rebuild only where those facts differ. Compare the incremental result with a fresh build after an edit, a deletion, a rename and a change to a previously absent input. Measure the same transition again; record avoided work and wall time through the last consumer.

**A child produces a byte stream.** Capture its bytes once. Compare three runs: the producer drained to a sink, the real consumer replaying the captured bytes from memory through its normal implementation, and the original pipeline. Preserve delimiters, byte order, malformed inputs and output consumption. Draining changes backpressure and replay removes pipe waits, so use the first two as attribution probes; subtracting their times does not recover overlapped pipeline stages. Compare any proposed scanner with the deployed byte-search routine. If the producer owns most of the delay, look for a repeated invocation or an existing listing to carry.

**A handoff looks expensive because its payload is large.** Measure from the start of sending until the receiver has a usable result, including decode and queueing. Compare it with the work the receiver would otherwise repeat. For a serial 80 ms handoff in a 20 s job, even a free transfer saves at most 0.4% at the same schedule. If it replaces a second multi-second walk, keep the transfer and verify that the second walk disappeared. Only investigate serialization throughput when its measured contribution can meet the objective.

## Scaling

One size gives a speed. Several sizes show which variable the cost follows. Vary one at a time:

| Hold fixed | Double, three times or more | A passing result |
| --- | --- | --- |
| the change and the answer | the repository | each counter grows as the design predicts: flat, or by a step per doubling for a `log` lookup; a stage declared linear stays within budget at the largest supported size |
| the repository | the change | cost follows the change and what it affects, clustered and scattered |
| the total number of edges | the largest single degree | no step multiplies the hub by its depth |
| the input | workers | speedup until a named limit: cores, bandwidth or a lock |
| the input | the memory limit | no slowdown at the budget, and a gradual one below it |

Compute the exponent from three doubled sizes, as the `variance-authority` skill's `references/superlinear.md`, "Confirm it", describes; it cancels the fixed cost and works for times and counters too. When a step does not grow beyond the noise, the cost is flat and the formula has no answer. Look at every interval: a jump in one of them is a cache, memory or file-descriptor limit.

Record work counters beside each time: files opened, bytes read, entries visited, blocks decoded, allocations. A counter shows growth before the timer can. For a CI gate, follow "A benchmark that gates counts" in `.agents/references/positions.md`.

Use the same generator at every size, such as `packages/sense/scripts/distill-corpus.mjs` with `--scale` and `--hub`, and check its shape against a real input: degree distribution, duplication, path length and the largest hub. Two different repositories are two shapes, not two points on one curve. Never multiply a small project's rate up to a large one; mark an extrapolation as one.

## Benchmark design

Use the workload's existing harness when available. Criterion or Divan can measure an isolated kernel and a process timer can measure the whole CLI. Use std::hint::black_box appropriately for inputs and consumed results; it is best-effort, not a correctness or constant-time guarantee. Generate deterministic representative fixtures outside timed sections unless generation is part of the workload. Measure allocation-inclusive and reused-buffer cases separately. Validate output before timing; consume it during timing. Separate setup, I/O, computation, startup and teardown only if reporting end-to-end measurements too.

Capture commit, rustc -Vv, target triple, Cargo profile, RUSTFLAGS, features, CPU, OS, power mode, dataset/seed, threads, repetitions, cache conditions and benchmark command. Avoid competing work; alternate baseline and candidate runs if drift matters. Use distributions and uncertainty, not a single lucky minimum. For request latency, use enough independent requests and record p50/p95/p99; benchmark sample quantiles are not automatically request quantiles. Use sustained workloads for throughput and memory. A gain smaller than noise is inconclusive.

## Tools

```sh
rustc -Vv
cargo test --release
cargo bench --bench <benchmark>
# Linux; replace placeholders, check event support and permissions first
perf stat -r 10 -e cycles,instructions,branches,branch-misses,cache-misses -- ./target/release/<binary> <args>
perf record -g -- ./target/release/<binary> <args>
perf report
# Assembly for library; inspect the generated target/release/deps/*.s
cargo rustc --release --lib -- --emit=asm
# macOS: discover installed Instruments templates
xcrun xctrace list templates
```

On macOS use Instruments Time Profiler, Allocations and supported CPU counter instruments; samply is another sampling option. On Linux use perf, heaptrack or DHAT as appropriate. Use cargo asm or objdump for focused disassembly. Inspect hot loops for calls, bounds checks, spills, vectorization, unnecessary loads and code bloat. Profilers and instrumented builds perturb timing; never compare instrumented against uninstrumented as a speedup. Hardware counter events vary by CPU and OS; check multiplexing and availability. Report unavailable counters rather than fabricating.

## Memory

- Name the metric. On macOS, `/usr/bin/time -l` reports `peak memory footprint` (what the system charges the process: dirty and compressed pages) beside `maximum resident set size`. Clean file-backed `mmap` pages count toward RSS but not toward the footprint, so mapping a published file can lower footprint without lowering RSS. On Linux, compare RSS with PSS and `memory.peak` of a cgroup when memory pressure matters.
- Sample the footprint while a stage runs and keep the maximum; a reading at stage boundaries misses the transient peak of work in flight.
- A heap profiler sees allocations through the allocator it instruments. Reconcile live bytes with process-level peaks to account for mappings, native libraries and other allocators.
- Attribute retained allocations to the owning caller. Grouping by allocation primitive alone hides which stage holds the data.
- For a stats-enabled jemalloc build, refresh the statistics epoch and compare allocated, active and resident bytes at the same stage. A gap between active pages and allocated bytes can persist when long-lived entries pin sparsely occupied slabs. Compare the process footprint under the same workload before crediting a smaller entry layout.
- Count retained capacity, not just length: a `Vec` grown by doubling can hold up to twice what it uses until it is shrunk or rebuilt exactly sized.

## Equivalence and noise

- Validate that the candidate answers exactly what the baseline answers before timing it. When output files are not byte-identical across two identical runs, compare decoded answers, with run-specific lines such as timestamps removed, and report the non-determinism as its own finding.
- On shared runners, alternate baseline and candidate in the same job. Repeat both elapsed time and peak memory measurements when contention or scheduling changes the amount of work in flight.

## Compiler experiments

Compare actual release defaults against targeted changes: thin/fat LTO, codegen-units=1, target-cpu=native for local experiments, explicit deployment CPU baseline, representative PGO. Measure compile time, binary size and startup as needed. Keep build flags identical across algorithm comparisons. Use matching LLVM tooling for PGO and separate training/test datasets. Do not ship native-only binaries to unknown hosts. Do not set panic=abort, disable overflow checks, enable unsafe float reassociation, or change allocator globally without evaluating semantics and integration. Verify compiler flags with current toolchain docs.

## Ledger template

| Metric | Baseline | Candidate | Delta |
|---|---:|---:|---:|
| ns/item or request latency | | | |
| items/s or GiB/s | | | |
| allocations/item | | | |
| peak footprint / index size | | | |
| cycles/item, instructions/item | | | |

Speedup = baseline elapsed / candidate elapsed for equal work. Throughput change = candidate / baseline - 1. State sample count, noise and workload. Mark missing metrics N/A. Include correctness checks, rejected designs, target limitations and next experiment. Never fill numbers from intuition.
