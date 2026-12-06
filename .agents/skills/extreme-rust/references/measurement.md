# Evidence, not vibes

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
