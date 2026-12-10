# Extreme M1 · Apple M-series

## Find the cost of emitting a match

Suppose a job reads newline-delimited records and forwards only payloads tagged `K\t`. A faster newline count can still leave the job slower if it writes a vector of positions that the next stage immediately walks. The [runnable projection](../examples/project.rs) lets you change the scanner and the handoff independently. Run from the skill directory with a Rust toolchain for the named target.

```sh
rustc --edition 2021 --target aarch64-apple-darwin -O examples/project.rs -o /tmp/project
rustc --edition 2021 --target aarch64-apple-darwin -O --test examples/project.rs -o /tmp/project-test
lipo -archs /tmp/project
arch -arm64 /tmp/project-test
for width in 16 256; do
  for engine in scalar neon group; do
    arch -arm64 /tmp/project "$engine" fused 30 "$width" 8
  done
  arch -arm64 /tmp/project neon offsets 30 "$width" 8
done
```

The arguments select the scanner, output strategy, timed passes, bytes per record and retention interval. Each run checks the output against an independent byte-slice projection, then times repeated scans of a warm 16 MiB fixture with reused buffers. Replace the last two arguments with a corpus path to repeat on actual bytes. Alternate engine order across runs. Keep file I/O and cold startup in the application timing when the job pays for them.

**Use NEON's lane layout to get positions.** Compare 16 bytes with newline to get 0xff or zero in each byte. On little-endian Arm, reinterpret adjacent bytes as a 16-bit lane, shift right four and narrow to a byte with `vshrn_n_u16::<4>`. Each input byte now owns four adjacent bits in one 64-bit word. Its first matching lane is `trailing_zeros() / 4`. Clear all four bits for that lane before emitting the next match. Clearing one bit would emit each match four times. Compare the `neon` path to `group`, which first ORs two compare vectors and uses one horizontal maximum to skip 32 bytes when both are empty.

| Median ns/input byte on one M4 Pro | 16-byte records | 256-byte records |
| --- | ---: | ---: |
| Scalar, fused output | 0.442 | 0.314 |
| NEON, fused output | 0.114 | 0.030 |
| Grouped NEON, fused output | 0.114 | 0.020 |
| NEON, offset list then output | 0.129 | 0.033 |

Five process runs per cell, alternating order, rustc 1.98.1, one worker, one retained record in eight, using the commands above. At width 16 every 32-byte group contains a match, so the extra empty-group check skips nothing. At width 256 it skips most groups. These are warm synthetic measurements on the named chip. Use the actual delimiter spacing, read size and output density on the deployment Mac to choose the kernel.

**Decide whether to keep positions.** On arm64, one million `usize` offsets occupy about 8 MB before capacity slack. When a single consumer walks them once, compare `offsets` with `fused` and inspect the reported scratch capacity. If multiple downstream queries reuse positions, include all of them before deciding to discard the list. For escaped or quoted formats, classify candidate structural bytes, carry quote and escape state across blocks, and compare emitted field boundaries and error positions against the format's parser.

**Scale the whole job.** Inspect core groups with `sysctl -a | grep 'hw.perflevel'`. Try one worker, the performance-core count and all available workers over record-aligned input ranges. Give each a separate output buffer. Include ordered assembly and sustained wall time on the same power setting. If scan time falls but wall time flattens, time the final copy and compare with a same-size streaming copy before tuning SIMD further.
