---
name: extreme-rust
description: Design, tune or audit Rust hot paths when throughput, latency or memory traffic matters for parsing, search, indexing, storage or moving records.
---
# Extreme Rust

State the operation the caller needs, the input distribution, the supported CPUs and the budget. For a parser, trace one record from input bytes through the last consumer. Count passes, bytes copied, allocations and required output per record. Include the lifetime of the backing input when proposing borrowed output.

Establish an optimized baseline and an output oracle. Keep input shape, requested fields, ordering, error offsets and build settings fixed across candidates. Start with eliminating work. For example, compare materializing every field with validating the record once and projecting just the fields the caller consumes. Include downstream decoding or copying in the timed operation.

## Choose an experiment

- For a suspected bandwidth or cache limit, estimate a local ceiling and vary the working set using the [hardware guide](references/hardware.md).
- When the open question is which representation to use, choose it with the companion skill `extreme-data-structures`. Bring its layout, access pattern and expected crossover back to the Rust benchmark.
- For implementing the chosen layout or changing allocation, SIMD or concurrency, use the [kernel guide](references/kernels.md). Compare the simplest correct implementation with the candidate on tiny, typical and sustained workloads.
- For a named deployment target, read its guide. Use the runner's observed CPU, enabled features and available workers to select the experiment.

| Deployment target | Experiment guide |
| --- | --- |
| Apple M1 and later M-series Macs | [Extreme M1](references/extreme-m1.md) |
| Amazon Arm Linux CI on Graviton | [Extreme Arm](references/extreme-arm.md) |
| Windows CI on Intel x86-64 | [Extreme Intel](references/extreme-intel.md) |

Use the [measurement guide](references/measurement.md) for profiling, peak memory, compiler experiments and the results ledger. Consult the [safety guide](references/safety.md) when changing unsafe code, target-feature dispatch, concurrency or input validation. The [bibliography](references/sources.md) is optional further reading.

Keep a candidate when it meets the workload objective and passes the oracle. Re-profile after a win. Stop at the agreed budget, a measured ceiling or the experiment limit. Report workload, machine, baseline and candidate distributions, memory cost, correctness checks and remaining bottleneck. If the target is unavailable, give the reproducible comparison and mark its result unmeasured.
