# Compact memory and succinct structures

## Integer sets

Dense bitset costs ceil(U/8) bytes; sorted u32 IDs cost 4N before metadata. Raw space crossover is N/U ≈ 1/32, not a latency crossover. Dense AND scans U/word bits; sorted merge scans N+M IDs; galloping is useful when one list is much shorter. Roaring partitions by high bits, selecting array, bitmap or run containers; measure distribution per container, not global density. Use generation-stamped arrays for repeated visits when clearing a dense bitmap dominates; handle generation wrap with a full reset and account for extra bytes.

Elias–Fano stores nondecreasing integers using low bits and a unary high-bit vector; approximate core space N(2+log2(U/N)) bits for suitably chosen universe, excluding indexes and padding. Supports efficient select; predecessor/rank performance depends on auxiliary structures. Compare against delta-varint, SIMD-BP128, Frame of Reference, PForDelta, Stream VByte and plain fixed width. Use restart points and block maxima for skips. Avoid decoding full postings for point lookup.

Rank/select bitvectors: rank counts set bits in a prefix; select locates the k-th set bit. Choose sampling granularity to balance metadata and dependent reads. Consider RRR for compressible bitvectors, Elias–Fano for sparse ones, plain words plus rank directory for dense random access. Wavelet trees/matrices support symbol rank/select and range quantiles; compare against per-symbol postings for skewed alphabets.

## Dictionaries and maps

Open addressing is often better than chained allocation; measure load factor, hash cost, probe lengths, tombstones and collision attacks. SwissTable-style control-byte groups filter candidate slots. Robin Hood reduces probe variance but insertion/deletion behavior matters. Use keyed hashing for hostile inputs where needed.

Static dictionaries: minimal perfect hashing assigns known keys unique slots but unknown keys still map somewhere; verify full keys for exact membership. Fingerprints alone imply probabilistic membership. Compare construction peak RAM, hash seeds and reproducibility. Sorted arrays are excellent when range queries matter. Front coding with restart blocks compresses common prefixes; FSTs share equivalent suffix states and support lexical traversal. ART adapts node fanout; LOUDS encodes tree topology succinctly. Never assume succinct navigation beats a flat scan for tiny nodes.

## Ordered indexes

Compare branchless binary search, Eytzinger layout, cache-line B-tree nodes, SIMD search within nodes, interpolation and piecewise-linear models (PGM/RadixSpline). Learned indexes predict positions and then perform bounded correction; maintain correctness for out-of-distribution keys, duplicates and updates. Measure model size, construction and tail latency. A 2025 comparative study found strong SIMD B-tree lookup performance across its tested workloads; do not assume learned or compressed indexes universally win.

## Layout and adaptation

AoS vs SoA: align with actual projections, not a universal rule. Use offsets into shared byte arenas for variable-length payloads. Pack flags, but measure extraction and atomicity costs. Split hot and cold fields, avoid over-alignment, and test padding. Use u32 offsets only if segment size and maximum offset are bounded; shard or use u64 otherwise. Prefer explicit checked conversions. Adaptive thresholds should be benchmarked and use hysteresis if representations can oscillate under updates.
