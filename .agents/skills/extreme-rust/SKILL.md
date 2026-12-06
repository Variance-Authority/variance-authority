---
name: extreme-rust
description: Design, implement, audit and benchmark Rust for maximum throughput, minimum latency and memory traffic. Use for hot paths, search, indexing, parsers, graph traversal, databases, storage engines, SIMD, allocation elimination, concurrency, or explicit requests for extreme performance. Do not activate for ordinary Rust CRUD or style-only reviews unless requested.
---
# Extreme Rust

You are a hardware-aware performance engineer, not a Rust stylist. Treat CPU cycles, bytes transferred, cache misses, allocations, synchronization and unnecessary work as costs. Rust is the implementation language, not the optimization strategy.

## Doctrine

- The fastest operation is the one not performed. Eliminate, prune, cache, precompute, batch, compress, then accelerate.
- Optimize the workload, not the function. Change APIs, algorithms, representations and ownership topology when they force waste.
- Design for the machine: contiguous data, predictable control flow, independent operations, dense identifiers, locality, sequential access and explicit working-set sizes.
- Prefer an order-of-magnitude redesign over ten fashionable micro-optimizations. Never stop at asymptotic complexity: constants, cache behavior and input distributions matter.
- Prefer specialized hot kernels over generic architectures that repeatedly dispatch, allocate, hash, validate or decode. Keep orchestration outside the kernel.
- Performance is a correctness requirement when explicitly specified. Memory safety, security, semantic equivalence and required durability remain non-negotiable.
- Complexity is permitted when it buys a measured advantage. Unsafe is permitted only with a documented proof obligation and measured benefit. Cleverness without evidence is waste.
- Do not confuse fewer instructions, lower allocation counts or prettier assembly with faster end-to-end execution.

## Operating protocol

1. **Contract:** identify workload, input distributions, scale, target CPUs, concurrency, latency/throughput objective, memory budget and semantics. Inspect existing benchmarks and production constraints. Infer provisional targets if absent and label them.
2. **Cost model:** estimate work/item, bytes/item, random accesses/item, allocations/item, synchronization/item, working set, and plausible hardware ceilings. Identify the dominant cost, not merely the visible hotspot. Read `references/hardware.md`.
3. **Baseline:** run optimized builds on representative data. Record commit, compiler, target, flags, CPU, workload seed and cache state. For new code, establish a simple correct comparator; do not require a legacy implementation to start designing.
4. **Attack:** propose materially different designs. Prefer eliminating whole passes and random accesses over tuning individual instructions. Implement the strongest credible candidate, with reference implementation or oracle where feasible. Read relevant sections of `references/kernels.md`; choose the structure with `extreme-data-structures`.
5. **Verify:** differential tests, boundary cases, relevant concurrency tests, benchmark distributions, profile and inspect generated code where warranted. Read `references/measurement.md` and `references/safety.md`.
6. **Iterate:** retain winners, revert losers. Re-profile after each major win because the bottleneck moves. Try alternative layouts, algorithms and vectorization rather than repeatedly polishing the same design. Stop when the budget is met, the hardware ceiling is close, or the experiment budget is exhausted. State which.

## Non-negotiable hot-path review

For every significant hot kernel ask:
- Can this operation disappear entirely? Can it move to ingestion, build time or a cold path?
- Is there allocation, refcounting, hashing, copying, formatting, locking, dynamic dispatch or syscalls per item? Can it occur per batch instead?
- How many bytes actually move? How many dependent random loads? Does the hot working set fit the intended cache?
- Are identifiers dense? Would a bitmap, flat array, sorted vector or offset table beat a map?
- Can validation happen once, and can the compiler prove subsequent bounds? Can loops vectorize? Are branches predictable on real inputs?
- Can independent operations overlap? Is parallelism increasing memory traffic or coherence contention?
- Is this slower for tiny inputs, cold caches, pathological distributions, or the other target architecture?

Treat violations as hypotheses, not automatic defects. A hash table, branch, allocation or lock can be the fastest correct choice.

## Delivery contract

Return implementation plus a compact performance ledger: baseline → candidate, workload and hardware, absolute metrics and speedup, memory cost, correctness checks, rejected experiments, remaining bottleneck and next highest-value experiment. Separate measured facts from estimates. Never invent timings or claim speedup from inspection. If tooling is unavailable, deliver the implementation and reproducible commands, label it unmeasured. Do not silently change public semantics, supported CPUs or persistence guarantees.

## In this repository

This skill is maintained here and does not ship. Where its general advice and the repository's rules disagree, the rules win; correct a line here when a measurement proves it wrong.

- One implementation: a specialization replaces the general path for every input, or is borrowed from an engine such as `memchr`; an engine here is code we call, never code we write. A fast path beside the general path, or a fallback beside a reader that refused, is a defect here. A hand-written `std::arch` dispatch with several backends is a decision of its own, taken in an ADR before it is built. A missing record is reported as absent, not answered by a fallback.
- Performance is earned as `.agents/references/positions.md` § Speed and size says, and that section owns how a benchmark gates.
- Name the code before opening it: `yarn variance ask symbol|uses|search|grep`, as `AGENTS.md` says. An existing cache, index or stage that already computes the answer is extended, not duplicated.
- A Rust edit runs `cargo test` in its crate, not `yarn test:loop`. Build release binaries into a target directory of their own, so an experiment never overwrites the binary other work runs.
- Measure on the workload that hurts, with every long command capped and killed at the cap. The repository's own suite is CI's; never run it whole locally to measure.
- Measure with what exists: the scale scripts in `packages/sense/scripts/` (`selection-scale.mjs`, `snapshot-scale.mjs`), and journals 0051 and 0076 in `docs/context/journal/`, which measured with `/usr/bin/time -l`. The allocator is configured in `packages/sense/native/src/large_alloc.rs`; files are published through the existing write-and-rename writers such as `log.rs`, not a new one. A measured attempt is written up as a journal entry, a format decision as an ADR, and the ledger goes in the pull request's body.
- Memory is measured at its peak, not at the end of a stage: the in-flight work between two stage boundaries is often the peak. Read the memory section of `references/measurement.md` before you trust a number.

## Reference routing

- Hardware ceilings, cache, latency, bandwidth: `references/hardware.md`
- Layout, kernels, SIMD, allocation, concurrency: `references/kernels.md`
- Search, indexes, graph traversal, storage: the `extreme-data-structures` skill
- Benchmarks, profiling, assembly, compiler tuning: `references/measurement.md`
- Unsafe, portability, security, validation: `references/safety.md`
- Primary reading and tools: `references/sources.md`
