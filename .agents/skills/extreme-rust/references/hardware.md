# Think in hardware

Build a rough model before touching implementation. Record actual target architecture and cache topology when obtainable; do not assume 64-byte cache lines or x86 latency figures on all CPUs. Apple Silicon and server x86 have different cores, SIMD widths, memory systems and scheduling.

## Ceilings

For N items, estimate minimum bytes read and written, operations, serialized dependency chain, and unavoidable output. A rough lower bound on elapsed time is the maximum of bytes / sustainable bandwidth, operations / sustainable throughput, and critical-path latency. This is optimistic: cache misses, contention, write allocation, decoding, NUMA and poor overlap can raise it. Measure a comparable streaming kernel to establish a local bandwidth ceiling rather than trusting marketing numbers. For 1 GiB streamed at 50 GB/s the ideal lower bound is about 21.5 ms, excluding all other costs.

| Symptom | Investigate | Possible intervention |
|---|---|---|
| Low IPC, random loads | dependency chains, cache/TLB misses | dense IDs, flatten nodes, reorder, batch independent queries |
| High bandwidth, little compute | bytes moved, redundant passes, write traffic | compression, fusion, narrow fields, avoid materialization |
| Branch misses | distributions and unpredictable decisions | split common case, masks, partition, branchless alternative |
| High instruction count | repeated work, parsing, hash, bounds, dispatch | precompute, specialize, vectorize, hoist |
| Poor thread scaling | bandwidth, false sharing, locks, scheduler | shard, local reductions, fewer workers, chunking |
| Tail spikes | allocation, faults, queues, resize, contention | reserve, reuse, bounded queues, warmup where contract permits |

## Locality

Calculate hot bytes per record with `size_of`, alignment, container capacity and indirect allocations. Optimize access patterns rather than only struct size. Separate hot and cold fields. Test AoS, SoA and tiled AoSoA. Use offset-addressed contiguous storage rather than pointer-heavy trees when mutation pattern permits. Dense arrays are not automatically better if sparse IDs explode memory. Blocking and data reordering can improve temporal locality; random prefetch is only useful with sufficient independent work and measured benefit. Test working sets below and above each relevant cache level and beyond RAM when storage is involved.

## CPU execution

Distinguish throughput (independent operations) from latency (dependent chain). Unroll selectively, use several independent accumulators, and avoid unnecessary serial dependencies. Check register pressure, spills and instruction-cache growth. Branchless code can do more work or extend dependency chains; benchmark against predictable branches. Avoid blanket inline(always), prefetch, alignment and SIMD policies. Wide SIMD may alter frequency or throughput on some CPUs. Measure actual deployment targets.
