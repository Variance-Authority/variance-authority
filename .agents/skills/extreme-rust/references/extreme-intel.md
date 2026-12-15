# Extreme Intel · Windows x86-64 CI

## Turn AVX2 comparisons into ordered records

Use the [projection example](../examples/project.rs) on the CI guest. It extracts newline positions, reads each record's two-byte tag and copies only requested payloads. Compare the same portable executable with two scanners. From the skill directory in PowerShell:

```powershell
Get-CimInstance Win32_Processor | Select-Object Manufacturer,Name,NumberOfCores,NumberOfLogicalProcessors
rustc --edition 2021 --target x86_64-pc-windows-msvc -O --test examples/project.rs -o project-test.exe
.\project-test.exe
rustc --edition 2021 --target x86_64-pc-windows-msvc -O examples/project.rs -o project.exe
foreach ($width in 16,256) {
    foreach ($engine in 'scalar','avx2') {
        foreach ($mode in 'fused','offsets') {
            .\project.exe $engine $mode 30 $width 8
        }
    }
}
```

Each run uses 30 warm passes over 16 MiB and retains one in eight records. Replace width and retention with a file path for a real corpus. The binary checks for AVX2 before entering the enabled function, including OS support for vector state as reported by Rust's feature detector. A guest without AVX2 can run the scalar experiment. Keep global compiler flags at the deployment baseline or the fallback itself may contain unsupported instructions.

**Keep the mask in a register.** Load a full unaligned 32-byte block, compare bytes to newline, extract one bit per lane with `_mm256_movemask_epi8`, and cast to `u32`. Bit 31 is a valid match. A signed `mask > 0` loop loses it. Emit `base + mask.trailing_zeros()`, then clear the low set bit with `mask &= mask - 1`. Iterate only while nonzero. For several delimiter kinds, OR the compare vectors before movemask if the consumer just needs positions. Use the original byte to distinguish kinds at emitted positions. Finish the last 0–31 bytes with a bounded scalar scan. The bundled tests compare exact positions and payload bytes for all 32 starting alignments and lengths through 96.

**Choose the next change from the four-way comparison.** If AVX2 beats scalar in fused mode, try the same kernel inside the real parser with validation enabled. If switching from offsets to fused output matters more, remove the intermediate list before investing in a wider vector. Repeat with retention 1 and 64 to separate output traffic from scanning. If the application has reusable offset consumers, charge all their work. Compare AVX-512 only on a runner exposing the particular byte instructions you need and measure sustained wall time including mask enumeration and output.

**Distinguish cold file time from a hot loop.** The harness reads the corpus before timing. If a batch job spends most of its elapsed time before the warm loop, use Windows Performance Recorder on the real command when the runner permits tracing:

```powershell
wpr -start GeneralProfile -filemode
.\your-parser.exe corpus.dat
wpr -stop parser.etl
```

In Windows Performance Analyzer, select the process and the parse interval. Use CPU Usage (Sampled) for scan, allocation and copy stacks, and File I/O and hard faults for time spent bringing bytes in. Compare buffered reads with a read-only mapping on the same immutable corpus. Measure first touch and warm rescans separately, alternate process order and include the write to the real consumer. If faults dominate the first run, changing the delimiter instruction cannot account for that interval. When scaling, try one worker and then additional record-aligned partitions inside the job's usable CPU count. Retain extra logical threads only when throughput including the ordered merge improves.
