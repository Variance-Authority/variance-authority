# Primary reading

These are external references, not bundled dependencies. Consult relevant sections rather than ingesting all pages indiscriminately.

- Rust Performance Book: https://nnethercote.github.io/perf-book/ — Rust-specific profiling and optimization.
- Algorithmica HPC: https://en.algorithmica.org/hpc/ — hardware-aware algorithms, SIMD, locality and CPU execution.
- Pragmatic Rust performance guidelines: https://microsoft.github.io/rust-guidelines/guidelines/performance/ — production constraints and practical counterpoints.
- Rust architecture intrinsics: https://doc.rust-lang.org/std/arch/ — feature detection and platform-specific kernels.
- Rust code generation attributes: https://doc.rust-lang.org/reference/attributes/codegen.html
- Rust PGO: https://doc.rust-lang.org/rustc/profile-guided-optimization.html
- Linux perf: https://www.man7.org/linux/man-pages/man1/perf-stat.1.html
- Rustonomicon: https://doc.rust-lang.org/nomicon/
- Miri: https://github.com/rust-lang/miri
- Criterion: https://bheisler.github.io/criterion.rs/book/
- Apple Instruments: https://developer.apple.com/documentation/xcode/instruments

Implementation study targets (inspect relevant versions, licenses and benchmark contexts): ripgrep, memchr, Tantivy, ClickHouse, roaring-rs, hashbrown. Borrow design ideas, not unverified performance claims.
