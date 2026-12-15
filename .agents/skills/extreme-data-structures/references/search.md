# Search structures and query planning

## Negative gates vs indexes

For a corpus of files, compare full SIMD scan, per-file gram filter, transposed gram bitmaps, global inverted gram postings and hybrid indexes. A filter avoids opening files but may still scan metadata for every file. An inverted index enumerates candidate IDs directly but has higher build/update cost. A transposed bitmap may be attractive for common grams and batch intersections. Test by corpus size, query length, frequency and working-tree churn.

Bloom filter with m bits, n insertions and k hashes has approximate false-positive rate (1-exp(-kn/m))^k under ideal independent uniform hashing; k≈(m/n)ln2. At 1% false positives the ideal budget is about 9.6 bits/key. Actual query false positives can be correlated, especially with overlapping grams. Blocked Bloom trades some statistical efficiency for locality. XOR/binary fuse filters are static and can have construction retries; Cuckoo/quotient filters support certain updates but have capacity and deletion constraints. Never clear bits in a standard Bloom filter to delete an item.

Normalize content in index and query identically, as the product's contract says; compare paths byte for byte. Split literal substrings into mandatory grams, deduplicate and intersect rarest first. Queries shorter than gram size, regex alternation, optional terms, fuzzy matches and normalization expansions prune nothing: the gate only removes candidates, and the exact check of what survives is the one answer, whether it pruned or not. No false negatives. Verify exact matching on authoritative content at the correct snapshot. Dirty overlays must shadow stale base entries and include new content even before indexing finishes.

## Dictionaries and postings

Dictionary: sorted strings, FST, front-coded blocks, hash table or dense gram table when alphabet permits. Postings: sorted document IDs, delta coding, block compression, Roaring, Elias–Fano. Add block maxima and skip data only if skipping offsets their overhead. Select intersection algorithm by size ratio and density: linear merge, gallop, bitmap AND, mixed array/bitmap probe. Store positions only if phrase/proximity queries justify their bytes. Separate candidate generation, exact matching and ranking.

Suffix array / FM-index: consider for static arbitrary substring workloads; account for construction memory, locate sampling, Unicode/byte semantics and updates. Wavelet matrix or compressed bitvectors can support FM rank operations. For approximate nearest neighbors, distinguish recall from exactness and benchmark HNSW/IVF/PQ against exact scan; unrelated to exact substring matching.

## Query planner

Estimate candidate cardinality, block/page touches, decompression and verification bytes. Use cheap selective gates first, avoid full materialization, stream top-k with a bounded heap; WAND/block-max WAND only with valid score upper bounds. For code search, separate lexical evidence, symbol aliases and semantic ranking; aliases should expand candidate retrieval deliberately, not silently alter exact-search semantics. Cache by corpus generation and query semantics.

## Experiment template

This repository already keeps a grep index with a signature per file, and source questions read a published index; find their code (`packages/sense/native/src/grep_file_index.rs`) and measure them first, so a candidate replaces or extends what exists.

Compare existing search with per-file blocked Bloom, transposed dense gram bitsets and adaptive inverted postings. Include short terms, rare identifiers, common substrings, case variants, dirty files, deleted files, and untracked files according to the product contract. Record indexed bytes/file, build/update time, candidate count, files opened, verified bytes, cold/warm p99 and exact recall. Choose a hybrid only if its incremental maintenance and query crossover justify it.
