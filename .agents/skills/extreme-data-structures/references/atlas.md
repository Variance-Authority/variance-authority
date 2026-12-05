# Selection atlas

Use these as competing hypotheses, not a mandatory shopping list. N = elements, U = integer universe, B = page/block size.

| Operation | Baseline | Advanced candidates | Key discriminator |
|---|---|---|---|
| Exact membership | Sorted Vec, hash set | Dense bitmap, Roaring, static MPHF + verification, quotient filter | U/N, update rate, exactness |
| Approximate negative gate | Bloom | Blocked Bloom, XOR/binary fuse, Cuckoo, quotient | Cache lines, build failures, deletions |
| Exact key/value | Sorted array, hash map | SwissTable, Robin Hood, ART, crit-bit, MPHF + keys | Key length, churn, ordering |
| Ordered lookup | Binary search | Eytzinger, SIMD B-tree, interpolation, PGM, RadixSpline | Distribution, cache, updates |
| Prefix dictionary | Sorted strings | Front coding, radix trie, FST, LOUDS | Prefix sharing, immutability |
| Substring | SIMD scan | Gram filter, inverted grams, suffix array, FM-index | Query length, corpus size, update cost |
| Integer set algebra | Sorted IDs | Dense bitset, Roaring, Elias–Fano, block postings | Density, skew, operation mix |
| Range count/select | Sorted array | Fenwick, segment tree, wavelet matrix, rank/select | Updates, dimensions, alphabet |
| Interval overlap | Sorted scan | Augmented interval tree, sweep line, segment index | Static vs mutable, output size |
| Spatial/nearest | Scan | R-tree, KD-tree, BVH, HNSW (approximate), IVF/PQ | Dimension, precision, clustering |
| Graph adjacency | Vec of Vec | CSR/CSC, delta-CSR, compressed WebGraph | Degree skew, mutations, locality |
| Reachability | BFS/DFS | SCC condensation, interval labels, hub labels, bitset closure | DAG shape, exactness, query frequency |
| Dynamic connectivity | BFS | Union-find (insert-only), rollback DSU, dynamic forests | Deletions, offline vs online |
| Ordered persistent map | Sorted file | B+ tree, copy-on-write B-tree, LSM | Range scans, write amplification |
| Append / scan | Record log | Columnar blocks, dictionary + RLE/bitpacking, zone maps | Projection, compressibility |
| Snapshot / version | Full copy | Persistent HAMT, path-copy tree, immutable runs + manifest | Sharing, reclamation, lookup depth |
| Heavy hitters / cardinality | Exact counts | Count-Min, SpaceSaving, HyperLogLog, Theta sketches | Error bound, mergeability, adversarial input |

Always ask whether a representation can be split: sparse vs dense, cold vs hot, immutable vs mutable, metadata vs payload, positive path vs negative gate. A hybrid may pay two lookups and more maintenance; quantify it.
