# Search, graph and storage playbook

## Search pipeline

Avoid touching the corpus. Separate candidate generation, exact verification and ranking. Compare direct scanning (optimized memchr/memmem or equivalent), per-file signatures, Bloom filters, inverted n-gram indexes, and compressed postings using actual query mix. Evaluate build/update time, disk/RAM footprint, query latency, cold start and false-positive candidate work. Short queries, common grams, Unicode normalization, case folding and regex require explicit fallback or conservative extraction. No false negatives for exact search. A filter only pays if saved verification exceeds filter overhead; measure the crossover.

Bloom estimates for m bits, n inserted distinct elements and k idealized independent hashes: p ≈ (1-exp(-kn/m))^k. Real workloads can differ. Test per-file and global layouts, blocked filters, grouped bitmap signatures and dirty-file overlays. Do not mistake estimated false-positive probability for corpus-level query latency.

For postings, compare sorted arrays and delta coding, dense bitmaps, Roaring-style containers, galloping intersection for skewed lengths, shortest-first intersection and skipping. Decode in blocks; avoid allocating intermediate result sets if streaming works. Verify candidate results with original content. Separate exact retrieval from heuristic ranking.

## Graph traversal

Dense interned node IDs, CSR offsets and contiguous edge arrays for immutable or mostly immutable graphs; compact reverse adjacency for reverse queries. Keep dirty overlays if rebuild cost dominates. Use bitsets or generation-stamped visitation arrays; handle generation wrap. Compare BFS with vector frontier, DFS stack and bidirectional search when semantics permit. Batch traversals or precompute reachability only if update rates, memory and amortization justify it. Avoid recursive depth hazards. Test skewed hubs, cycles, disconnected nodes and high fan-out. Account for edge visits and random loads, not merely node count.

## Storage

Use immutable segments, compact offsets, versioned headers, checksums and explicit endian format where warranted. Validate externally sourced lengths and offsets once before exposing safe views. mmap is not free: page faults, random I/O, page cache and file truncation matter. Compare buffered reads and mmap for cold/warm scenarios. Require stable backing-file lifetime; never permit external mutation to invalidate mapped references. Separate crash consistency, atomic publishing and durability guarantees from throughput measurements. Benchmark updates and compaction, not just read-only snapshots.

## Workload matrix

For each engine measure tiny, typical, huge; selective, common, absent; warm, cold; read-only and concurrent updates; single and multiple queries. Report latency distribution, candidates verified, bytes read, index build/update cost, peak RSS, on-disk bytes and correctness versus exhaustive reference. Treat approximate modes as separate explicit contracts.
