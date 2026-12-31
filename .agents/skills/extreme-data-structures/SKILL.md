---
name: extreme-data-structures
description: Design, select, invent, benchmark and evolve hardware-aware data structures and persistent indexes, most of them in the native crate `packages/sense/native` and its on-disk formats. Use for search, graph traversal, membership, range queries, compact representations, storage engines, mmap, incremental indexes, serialization, caching, or scaling beyond RAM. Prefer workload-specific layouts over generic collections; require exact semantics and measured tradeoffs.
---
# Extreme data structures

The representation is the algorithm. Design for bytes moved, dependent loads, pages touched, and work avoided. A generic collection is a baseline, not a design constraint. Prefer a simple flat structure when it wins. This skill complements `extreme-rust`: choose the representation here, optimize its implementation there.

## Mandatory design loop

1. **Extract the workload.** Identify exact operations, query mix, selectivity, cardinality, universe size, entropy, skew, correlations, duplicate semantics, locality, mutation rate, lifetime, concurrency, and expected growth. Inspect the existing code, file formats, and real datasets. Label unknowns; never fabricate distributions.
2. **Define contracts.** Specify exact vs approximate results, ordering, identity, snapshot visibility, durability, deletion, and compatibility. A candidate filter may produce false positives; it must not suppress true matches. Verify candidates against authoritative data.
3. **Quantify the baseline.** Bytes/key and bytes/edge including allocator overhead, peak build memory, bytes read/written per query/update, random accesses, page faults, p50/p95/p99, throughput, build and recovery costs. Establish a flat-array or standard-library baseline; measure end-to-end as well as primitives. Write the cost of every stage in the size of the repository, the change and the answer, as [sublinear workflows](references/sublinear.md) shows; look first at a stage that grows with the repository, when removing it would recover the time the target needs. Start from the command somebody waits on, as `extreme-rust`'s `references/journeys.md` describes.
4. **Generate competing representations.** At minimum compare a simple packed representation, a specialized structure, and a hybrid if meaningful. Consider sorted arrays, adaptive containers, succinct encodings, probabilistic gates, immutable segments and mutable overlays. Reject candidates based on workload evidence, not fashion.
5. **Model the crossover.** Express costs as functions of N, density, selectivity, mutation rate, residency and budget. Account for conversion, rebuilds, metadata and temporary allocations. Identify where each contender loses. Compression is a compute/I/O tradeoff, not a goal by itself.
6. **Prototype the highest-leverage alternatives.** Use realistic sizes across cache, RAM and disk boundaries; include adversarial cases. Reuse trustworthy implementations when appropriate. Invent only when composition or existing libraries cannot meet the contract.
7. **Choose and ship.** Record why it wins, its limits and its migration plan; the structure it replaces is removed, not kept as a fallback. Preserve observable behavior; validate against an independent reference. For durable data, test interrupted publication, corruption, compatibility and recovery. No unmeasured speed claims.

## Representation doctrine

- Replace pointers with dense IDs and relative offsets where lifetime and identity allow. Separate stable external IDs from compact internal IDs. Explicitly bound integer widths and overflow.
- Separate mutable build format, immutable query format and wire format when their needs differ. Keep hot fields together; split cold metadata. Encode sorted monotone sequences; do not decode whole structures to answer tiny queries.
- Exploit density, skew, ordering, repetition, topology and known access patterns. Use per-block adaptive representations when heterogeneous data warrants it. Measure dispatch and metadata cost.
- Lay records out in the order the dominant query visits them, and measure the result with the locality quantities in `extreme-rust`'s `references/hardware.md`. A smaller structure that scatters one query across more pages can lose.
- Bound the peak while building, merging and growing, not only the finished size. A compact index that needs several times its size to build fails on the machine that needed it compact. `extreme-rust`'s `references/pressure.md` has the peak formula and the constrained run.
- Push selective cheap operations before expensive ones. Fuse intersection, filtering and aggregation; avoid materializing intermediates. Plan query execution using cardinality and cost estimates.
- Prefer immutable mmap-friendly segments plus small overlays for read-mostly data when consistency and update economics permit. mmap is not a guarantee of speed or residency. Compare buffered I/O and account for cold faults.
- Treat on-disk bytes as an untrusted format. Specify byte order, alignment, version, bounds, checksums and publication rules. Never serialize native pointers or assume Rust layout is a stable ABI.
- Make maintenance costs visible: compaction, tombstones, write/read/space amplification, snapshot pinning and migration. Do not hide costs outside the benchmark.
- Approximation is allowed only under an explicit error contract. Deletions, stale filters, hash collisions and mismatched generations must not break exact query semantics.

## In this repository

This skill is maintained here and does not ship. Where its general advice and the repository's rules disagree, the rules win; correct a line here when a measurement proves it wrong.

One implementation: a structure replaces the one that answers the same question, and a missing or stale record is reported as absent, never answered by a fallback path. Files are published through the existing write-and-rename writers such as `packages/sense/native/src/log.rs`, not a new one. Performance is earned as `.agents/references/positions.md` § Speed and size says. Before you design a representation, find the one already there: `yarn variance ask search --query <what it stores>` and `ask symbol`, as `AGENTS.md` says. Read the on-disk formats and their readers; measure on the workload that hurts. What exists is evidence, not a decision: judge it by the contract, and change it rather than adding a second structure for the same answer.

## Load references selectively

- [Selection atlas](references/atlas.md): operations and competing families; start here when exploring.
- [Compact memory](references/memory.md): sets, maps, rank/select, succinct structures and integer coding.
- [Search and query planning](references/search.md): grams, postings, dictionaries, filtering, ranking.
- [Graphs and incremental computation](references/graphs.md): CSR, reachability, deltas, dependency invalidation.
- [Sublinear workflows](references/sublinear.md): cost in repository, change and answer size; read sets, cutoff, carry, fixed-size answers.
- [Persistent storage](references/storage.md): B-trees, LSM, segments, mmap, crash consistency.
- [Measurement and decision record](references/verification.md): benchmark matrix, invariants, crossover calculations.
- [Research and implementations](references/sources.md): papers and code to investigate before inventing.

For a small task, perform a proportional version of the loop; do not turn a local change into a database project. For a new architecture, return a representation decision record and evidence. If performance cannot be measured, label the design provisional and provide a runnable experiment plan.
