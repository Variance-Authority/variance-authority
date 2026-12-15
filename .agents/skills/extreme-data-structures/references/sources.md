# Research shelf

These are starting points, not endorsements of current crate versions or APIs. Inspect primary sources and implementation licenses, maintenance, portability, correctness and benchmark methodology before adoption.

- Succinct structures: https://github.com/vigna/sux-rs ; https://github.com/vigna/Sux ; https://github.com/vigna/webgraph-rs
- Comparative evaluation (2025), compressed/learned/traditional integer indexes: https://doi.org/10.4230/LIPIcs.SEA.2025.5
- Roaring format and implementations: https://github.com/RoaringBitmap/RoaringFormatSpec ; https://github.com/RoaringBitmap/CRoaring ; https://github.com/RoaringBitmap/roaring-rs
- Static string FST: https://github.com/BurntSushi/fst ; search engine layouts: https://github.com/quickwit-oss/tantivy ; exact scan: https://github.com/BurntSushi/ripgrep
- Adaptive Radix Tree: Leis et al., The Adaptive Radix Tree: ARTful Indexing for Main-Memory Databases (ICDE 2013).
- Learned index foundations: https://arxiv.org/abs/1712.01208 ; https://pgm.di.unipi.it/ ; https://github.com/learnedsystems/RadixSpline
- Hashing/filter candidates: https://github.com/FastFilter/xor_singleheader ; https://abseil.io/about/design/swisstables ; https://github.com/rust-lang/hashbrown
- Integer compression: https://github.com/lemire/FastPFor ; https://github.com/lemire/streamvbyte
- LSM design tradeoffs: https://doi.org/10.1145/3514221.3522563 ; https://github.com/facebook/rocksdb/wiki ; https://github.com/fjall-rs/fjall
- Page-oriented durable structures: https://www.sqlite.org/fileformat.html ; https://www.sqlite.org/atomiccommit.html ; https://github.com/cberner/redb
- Columnar formats: https://parquet.apache.org/docs/file-format/ ; https://arrow.apache.org/docs/format/Columnar.html ; https://clickhouse.com/docs/engines/table-engines/mergetree-family/mergetree
- Hardware and Rust: https://en.algorithmica.org/hpc/ ; https://nnethercote.github.io/perf-book/ ; https://github.com/RazrFalcon/memmap2-rs
- Graph reachability: GRAIL: Scalable Reachability Index for Large Graphs (Yildirim et al., PVLDB 2010); WebGraph framework (Boldi and Vigna, WWW 2004).
