# Extreme M1 · Apple M-series

Launch each benchmark executable with `arch -arm64 <binary> <args>` so both runs use native arm64 code. Identify the chip with `sysctl -n machdep.cpu.brand_string`. Inspect the exposed core and cache groups with `sysctl -a | grep 'hw.perflevel'`. Record power mode and use sustained samples on the same Mac. A short burst on a cool laptop can hide a throughput loss once it warms up.

**When delimiter classification dominates**, compare a scalar scan, a tuned byte-search routine and, for several structural bytes, a 16-byte NEON compare-and-combine loop. NEON lacks the x86 byte movemask instruction. For sparse matches, test a horizontal maximum of the combined compare lanes, skipping empty vectors before extracting positions. For dense matches, time position extraction and emission together. Sweep delimiter density with equal input bytes. Include quoted delimiters, escape runs across vector boundaries and tails in the oracle for a quoted format.

**When the span list or copies dominate**, compare a scanner that writes offsets then reloads them with one that consumes each block's matches immediately and appends the requested output to caller-owned storage. Count input bytes retained by borrowed spans through the consumer. Sweep batch sizes from cache-resident to streaming and compare against a same-size read-and-write loop on this Mac.

**When one core wins but the process stalls**, split at known record boundaries, reuse worker-local output and include the ordered merge. Sweep one worker, the reported performance-core count and the full available count. These are worker counts, not affinity settings. Inspect scheduling with Instruments when available. Choose by sustained end-to-end records/s and peak footprint at the required concurrency.
