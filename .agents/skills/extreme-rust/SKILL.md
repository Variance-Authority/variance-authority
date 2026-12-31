---
name: extreme-rust
description: Design, tune or audit Rust hot paths when throughput, latency, peak memory or growth with repository size matters for parsing, search, indexing, storage or moving records.
---
# Extreme Rust

Start at the operation the caller waits for, and write it down as a [journey](references/journeys.md): who acts, from what state, and when they can use the answer. State the target saving or latency budget, input distribution and supported CPUs. If the task gives no target, rank candidates by recoverable time on the representative run. Reproduce the input **and the transition** that is slow: a cold build, a no-change run and a small edit can take different paths. Time through the last required worker. Identify which stage delays completion, what starts it, and how much wall time the proposed change could recover. Where stages overlap, use their timeline.

For a multi-stage job, follow [where the elapsed time goes](references/measurement.md#where-the-elapsed-time-goes) to distinguish filesystem work, child processes, repeated derivation and local compute. If a valid upstream result can remove the expensive stage, test that first. If the suspect costs less than the required saving even when removed entirely, leave it alone. When attribution is missing, the next experiment measures the suspect's share.

For a measured parser bottleneck, trace one record through the last consumer. Count passes, bytes copied, allocations and required output. Include the lifetime of borrowed input and downstream decoding or copying. Establish an optimized baseline and an output oracle. Keep input shape, requested fields, ordering, error offsets and build settings fixed across candidates.

## Remove work before speeding it up

Take the first step that can meet the target, and measure again before the next:

1. Skip the work: an unchanged input, an answer already derived, output nobody reads.
2. Make it follow the change instead of the repository. [Prove the growth](references/measurement.md#scaling) at several sizes; a faster kernel only delays a linear toll.
3. Touch fewer bytes and pages: seek, share, fuse passes, order data by use.
4. Lower the peak, so the result holds on a small or busy machine. Follow [memory pressure](references/pressure.md).
5. Use the core better: layout, branches, SIMD, then threads.

## Choose an experiment

- For a suspected bandwidth or cache limit, estimate a local ceiling and vary the working set using the [hardware guide](references/hardware.md).
- When the open question is which representation to use, choose it with the companion skill `extreme-data-structures`. Bring its layout, access pattern and expected crossover back to the Rust benchmark.
- For implementing the chosen layout or changing allocation, SIMD or concurrency, use the [kernel guide](references/kernels.md). Compare the simplest correct implementation with the candidate on tiny, typical and sustained workloads.
- When local scanning or moving payload bytes accounts for enough elapsed time to matter, choose the guide for the deployment target. Compare with the production kernel, including any optimized library it already uses.

| Deployment target | Experiment guide |
| --- | --- |
| Apple M1 and later M-series Macs | [Extreme M1](references/extreme-m1.md) |
| Amazon Arm Linux CI on Graviton | [Extreme Arm](references/extreme-arm.md) |
| Windows CI on Intel x86-64 | [Extreme Intel](references/extreme-intel.md) |

Use the [measurement guide](references/measurement.md) for profiling, peak memory, compiler experiments and the results ledger. Consult the [safety guide](references/safety.md) when changing unsafe code, target-feature dispatch, concurrency or input validation. The [bibliography](references/sources.md) is optional further reading.

Keep a candidate when it meets the workload objective and passes the oracle. Before keeping it, run the hostile journeys whose code or data it changes, not only the one it was built for; a local tune may need one or two. Re-profile after a win. Stop at the agreed budget, a measured ceiling or the experiment limit. Report workload, machine, baseline and candidate distributions, memory cost, correctness checks and remaining bottleneck. If the target is unavailable, give the reproducible comparison and mark its result unmeasured.
