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

Locality is a property of the order of access, so measure the order. Log the sequence of record IDs, or offsets, that one real query touches and compute:

- **Useful density:** bytes the query needed divided by bytes in the lines, pages or blocks it touched. At 8 useful bytes per 64-byte line, seven eighths of the traffic is waste, and when the loop waits on memory, a hot/cold split comes before instruction tuning.
- **Distinct lines and pages:** from a cold cache, the floor on cache and TLB fills. Compare with the count for the same records packed together.
- **Dependent chain:** loads whose address comes from the previous load. Only these pay full latency one after another; independent misses can overlap.
- **Reuse distance:** distinct lines touched between two uses of the same record, times the line size. Well above the cache size, expect the second use to miss.

Then change the order before changing the instructions:

1. **Lay out by use.** Number records in the order the main traversal visits them, so neighbours in the graph are neighbours in memory. Reordering must keep the stable external identity, for example in a side table.
2. **Batch and sort the probes.** Collect a frontier or a set of lookups, sort by offset, then read. Random access becomes one forward pass, at the price of a sort and a buffer.
3. **Block it.** Finish all work on a chunk that fits in the private cache before moving on. Partition large joins and group-bys so that each part fits.
4. **Keep it on one core.** Let the worker that wrote a chunk process it next. Separate the writers' cache lines only as [kernels](kernels.md#concurrency) says.

Apply the same questions one level down: a page fault, a file open and a system call are also misses, with a far higher price. Pack values read together into one block, and batch the opens.

To credit the *order* with a win, run the same instructions on the same records in shuffled order. If shuffled is as fast, the order did not earn it. That test says nothing about density: a denser layout can make both orders fast, so compare the lines touched before and after.

## CPU execution

Distinguish throughput (independent operations) from latency (dependent chain). Unroll selectively, use several independent accumulators, and avoid unnecessary serial dependencies. Check register pressure, spills and instruction-cache growth. Branchless code can do more work or extend dependency chains; benchmark against predictable branches. Avoid blanket inline(always), prefetch, alignment and SIMD policies. Wide SIMD may alter frequency or throughput on some CPUs. Measure actual deployment targets.
