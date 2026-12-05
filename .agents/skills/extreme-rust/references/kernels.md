# Kernel design

## Representation and ownership

- Encode known bounded IDs as u32 or smaller only after checked conversion and documented limits. Use usize for indexing where appropriate. Measure conversion overhead and actual footprint. Do not use repr(packed) as a default.
- Intern recurring strings; compare compact IDs. Retain original bytes if semantics require them. Use offset + length into shared storage, arenas with explicit lifetime, flat adjacency arrays, and cold side tables when appropriate.
- Prefer caller-owned output, reusable scratch buffers and batch APIs. Reserve accurately; avoid zero-initializing huge buffers if initialization can safely be delegated to a proven mechanism. Measure peak memory and retained capacity, not just allocation counts.
- Avoid per-item Arc cloning, boxing and trait-object calls in hot loops where batching or concrete kernels can remove them; an `Arc` clone that replaces a copy of a large buffer is the exception. Generic monomorphization can increase code size; inspect.
- Measure each cached entry with `size_of` and multiply by the entry count before choosing what to shrink. An empty `OnceLock<T>` or `Option<T>` still occupies at least `size_of::<T>()`: when one variant makes `T` large (a `Result` whose error enum is 96 bytes), hold that variant behind an `Arc`, so the cell is small filled or empty. When a failure propagates to every entry beneath the one that failed, hand on the failing entry's `Arc` instead of wrapping each copy anew.
- A smaller entry can cross into another allocator size class, and long-lived entries that share a class with short-lived blocks pin half-empty slabs. Peak memory can then rise while live bytes fall. Before you credit or blame a layout change, compare the allocator's allocated bytes with its resident bytes at the same moment, as [measurement](measurement.md#memory) says.
- Share before you intern. When the same substring is copied per item (one source line per declaration on that line), share it within its unit as `Arc<str>`: one clone is a refcount increment, far below copying the text. Global interning costs a hash per item and a table that lives as long as the interner; choose it when duplicates cross units.
- Pick hash functions for threat model and key distribution; prehash only if compatible with equality and collision handling. Avoid repeated hashing by using entry APIs or dense IDs.

## Loop transformation

Fuse passes if it reduces traffic without destroying vectorization or locality. Split loops if it enables simple kernels or keeps working sets smaller. Use slices, zip, chunks_exact and split_at to make bounds explicit. Establish length and alignment invariants outside loops. Prefer safe code that produces equivalent machine code. Do not replace iterator chains with manual indexing on stylistic grounds.

Try algorithmic specialization: sorted input, highly selective filters, sparse versus dense input, fixed-width records, common value distributions. A specialization that wins replaces the general path for every input the workload holds; one that wins only for some inputs is a second path, and is borrowed from an engine or not built.

## SIMD escalation

1. Start with scalar oracle and vectorizable safe loop. Inspect optimized assembly for the actual target.
2. Use established libraries for byte search, vectorized parsing or bit operations when they fit semantics. Compare against auto-vectorized code.
3. If still limited, and an ADR has taken the decision (see the skill's "In this repository"), implement explicit SIMD using stable `std::arch` intrinsics for appropriate targets. For x86_64 consider baseline SSE2, AVX2, and AVX-512 only when supported and beneficial. For aarch64 consider NEON and other extensions according to target support. Avoid assuming portable SIMD is stable; check toolchain.
4. Dispatch by compile-time guarantee or runtime feature detection. Resolve once at operation/batch level. No unsupported instruction may execute. Handle tails, zero length, unaligned slices, and lane boundaries. Never read beyond valid initialized memory merely because the result is masked.
5. Differential test each available backend against scalar; test lengths around vector widths, offsets, adversarial data and the scalar backend. Report per-target results separately.

Useful primitives: compare + mask extraction, population count, trailing zeros, vectorized byte classification, gather only when competitive with contiguous alternatives, reductions, bitset intersection and delta decoding. Prefer removing work before accelerating it.

## Concurrency

Use independent chunks with thread-local accumulators, scratch and output. Merge in bulk. Measure one thread first; plot scaling against physical cores and memory bandwidth. Avoid per-item atomics and shared work queues if static partitions fit. Use work stealing when imbalance justifies it. Pad hot independently written fields only when false sharing is established; padding consumes cache. Separate compute kernels from async I/O orchestration. Do not use relaxed atomics or lock-free algorithms without a synchronization proof. Preserve cancellation, ordering and backpressure semantics.
