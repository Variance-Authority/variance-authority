# Verification and representation decision record

## Experiments

Build a deterministic generator with explicit seed and a real anonymized/representative corpus when available. Test N across L1/L2/LLC/RAM/disk residency (use actual machine capacities), dense/sparse, uniform/Zipf/clustered/adversarial keys, duplicates, empty and maximum-sized inputs, sorted and random arrival, hot/cold query mix, hits/misses, selective/unselective scans, single/multi-threaded and updates during reads. Separate build, steady state, update, compact, reload, and crash recovery. Include allocation and teardown where production pays them. Measure p50/p95/p99 with sufficient samples; report uncertainty and actual machine/compiler/config. Do not claim cold-cache results without documenting how coldness was established; distinguish OS cache, application cache and CPU cache.

Metrics (how to read memory is in `extreme-rust`'s `references/measurement.md`): bytes/key or edge including index metadata; peak construction footprint, and the ratio of that peak to the finished size; file size; bytes decoded and touched/query; CPU cycles/instructions/cache/branch misses where counters available; page faults; physical/logical read and write amplification; latency/throughput; recall for approximate results; update/rebuild cost; compaction debt. Use platform tools (Linux perf, macOS Instruments, counters if supported), and explicitly mark unavailable measurements. Compare equally optimized baselines and prevent dead-code elimination. Use identical logical data and outputs.

## Correctness

Differential test against a simple independent oracle (sorted Vec, map, brute-force scan or BFS). Property test operation sequences, boundary widths, malformed bytes, truncation, overlapping offsets, duplicates, deletion, snapshot isolation and concurrent publication. Fuzz deserialization; test unsafe with appropriate tools where supported. Verify exact equality or explicitly specified error bounds. For filters used to prune exact queries, assert no false negatives after every update, reload and compaction. For approximate top-k report recall@k against exact ground truth. Inject crashes/failures at durable transitions; process-kill tests alone do not prove power-loss durability.

## Crossover worksheet

Compare total cost over horizon H: build + Q*query + W*update + maintenance + recovery (weighted by product goals); impose hard space/latency/correctness budgets separately. A filter with cost F and probability p of passing a candidate whose exact check costs V is worthwhile when F+pV < V under the actual workload. Measure correlation, cache effects and batched behavior. An index build cost B amortizes after roughly B/(scan_cost-index_cost) queries only if savings are positive and maintenance is excluded or separately included. For dense vs sparse representation, model per block and verify crossover experimentally.

## Decision record (required for consequential changes)

It goes in an ADR for a format decision, a journal entry for a measured attempt, and the pull request's body for the ledger.


- Contract, input distribution, query/update mix, scale and hardware; assumptions/unknowns.
- Existing representation and measured baseline.
- Candidates and layouts: widths, byte budgets, build path, query path, mutation path, persistent format and invariants.
- Analytical crossover and risks; measured matrix with reproduction commands.
- Selected design, rejected alternatives and reasons; no evidence means provisional.
- Migration/versioning, recovery, tests and operational thresholds.

Never declare a winner from a single synthetic benchmark. Do not trade silent incorrectness for speed. Stop when the next optimization cannot justify complexity against the actual budget.
