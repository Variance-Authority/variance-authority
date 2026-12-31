# Persistent data structures and storage engine design

## Choose a mutation model

- Static/read-mostly: immutable sorted runs, mmap arrays/FST/postings, sparse block index, optional negative filters. Build sequentially; publish a new generation. Best when rebuild/merge cost is affordable.
- Mutable ordered: page-oriented B+ tree, slotted pages, prefix compression, fence keys and sibling links. Compare in-place updates + WAL versus copy-on-write roots. Page splits, fill factor and overflow values matter.
- Write-heavy: LSM with memtable, sorted immutable runs, Bloom filters, sparse block indexes and compaction. Leveled vs tiered trade read, write and space amplification; tombstones must survive until older values cannot reappear. Measure compaction debt, stalls and peak temporary disk usage.
- Append-heavy analytical: columnar segments, zone maps, sparse primary indexes, dictionary/RLE/FOR encodings, projection and late materialization. Min/max pruning works only when values cluster; measure ordering choices.
- Random mutable hash: extendible/linear hashing, bucket pages, overflow chains; compare range limitations and crash consistency.

## On-disk layout

Design a format, not a memory dump. Example: fixed header (magic, version, feature flags, byte order, generation, section count), bounded section directory (kind, offset, length, alignment, checksum), independent blocks with restart points and codecs, footer/manifest. Define exact integer widths, limits and unknown-field policy. Check arithmetic overflow, bounds, overlap, alignment, monotonic offsets and decompression limits before exposing views. Checksums detect corruption, not malicious tampering. Never assume repr(C) alone defines a portable format; avoid transmuting arbitrary bytes into Rust references. Relative offsets survive mapping at different addresses. Keep the reader valid for the backing file lifetime; never mutate/truncate a mapped published segment.

## I/O and locality

Compare mmap, pread/buffered I/O, explicit caching and asynchronous batched reads where supported. mmap avoids explicit copying in many cases, but page faults, page tables, eviction and random I/O remain. A warm page cache is not a cold disk benchmark. Measure major/minor faults, bytes read, footprint as `extreme-rust`'s `references/measurement.md` reads it, latency under memory pressure, and OS differences. Count blocks and distinct pages per query as well as bytes: two 4 KB reads at opposite ends of a file can cost more than one 64 KB read. Give each block what one query needs together, and keep the directory small enough to read whole. Group frequently co-accessed blocks; use sparse directories to avoid loading huge indexes. Choose page/block size from access and compression granularity, not just hardware page size. Prefetch only when predictability and bandwidth justify it.

## Publication and recovery

For rebuildable indexes, explicitly decide whether loss of latest update is acceptable; stale data must never masquerade as current. For durable publication: write new immutable segment to temporary file, validate, flush file data/metadata as required, rename within filesystem, sync containing directory where supported; publish manifest with the same durable protocol after referenced files are durable. Atomic rename alone is not power-loss durability. Verify filesystem/platform guarantees; use platform-specific full sync if required. Readers pin manifest generation; reclaim obsolete segments only when no reader or recoverable manifest needs them. For multiwriter systems use a lock, transaction or compare-and-swap publication protocol with conflict handling. WAL records need length, checksum, ordering and idempotent replay; document commit point. Test interruption at every publication boundary, torn/truncated files, failed sync and disk-full. Recovery must validate manifest references before serving queries.

## Overlay semantics

Base + overlay is a logical snapshot, not simply a union. Newest visible entry wins; tombstones shadow base; renames preserve or replace identity according to contract. Overlay keys must bind to the base generation and input snapshot. Compact under a consistent snapshot; concurrent updates either flow into next overlay or require retry. Track read amplification (# runs and bytes), write amplification (physical/logical bytes), space amplification, build peak memory and recovery latency. No unbounded overlay chains.
