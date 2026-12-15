# Extreme Arm · Amazon Graviton CI

## Distinguish an empty scan block from expensive output

On a Linux Arm runner, try skipping empty groups of bytes before extracting match positions. The [projection example](../examples/project.rs) implements both kernels on little-endian AArch64. It scans newline-delimited records, forwarding the payload of each `K\t` record. From the skill directory:

```sh
uname -m
lscpu
grep Cpus_allowed_list /proc/self/status
rustc --edition 2021 -O --test examples/project.rs -o /tmp/project-test && /tmp/project-test
rustc --edition 2021 -O examples/project.rs -o /tmp/project
for width in 16 256; do
  for engine in scalar neon group; do
    /tmp/project "$engine" fused 30 "$width" 8
  done
done
```

The last three numbers are passes, record width in bytes and how often a record is retained. The position and output tests include unaligned slices, tails and an unterminated last record. Each timed run checks the output before reusing its buffers. Repeat with the last two arguments replaced by a representative corpus path. The fixture deliberately lets you vary delimiter density without changing total input bytes.

**Read the generated loop.** In `group`, two independent 16-byte loads and byte comparisons feed an OR and a horizontal maximum. An empty 32-byte group advances with no scalar mask extraction. A nonempty group extracts positions from both original vectors in order. Discarding the originals would lose which half contained the match. In `neon`, each vector goes directly to extraction. With 16-byte records the group test always takes the extraction path. With long records most groups skip it. Select by ns/input byte on the runner. To investigate a difference, run:

```sh
perf stat -r 5 -e task-clock,cycles,instructions,branches,branch-misses -- /tmp/project group fused 100 256 8
perf stat -r 5 -e task-clock,cycles,instructions,branches,branch-misses -- /tmp/project neon fused 100 256 8
```

The counters cover the whole process including setup and oracle. Increase passes until setup is a small fraction, or instrument only the hot region before computing cycles per scanned byte. With restricted PMU access use the harness's elapsed ns/input byte. If the running process and toolchain support SVE, compare a predicated scan against the winning NEON path: advance by the runtime vector length, predicate the final load, test for any matching lane before extracting positions. Keep the portable binary's feature check outside the block loop. A vector length assumed from a different Graviton generation invalidates this comparison.

**Account for the CPU time the job can spend.** Resolve the cgroup v2 path from `/proc/self/cgroup` and its cgroup2 mount. At the job and visible ancestors read `cpu.max`, `cpu.stat` and `cpuset.cpus.effective`. In `cpu.max`, `max` means no quota at that level. For `150000 100000` the budget is 1.5 core-equivalents: compare one and two workers when affinity permits. For `50000 100000` start with one worker. Record the change in `nr_throttled` and `throttled_usec` over each run. If throttling rises and elapsed throughput stays flat, increasing workers is spending the quota earlier.

**Price the handoff.** Compare `/tmp/project neon offsets 30 16 8` with `/tmp/project neon fused 30 16 8`, then repeat with retention interval 1. The input and structural scan stay fixed while emitted bytes grow. For a sharded job, compare worker-local compact buffers plus an ordered copy against a length pass, prefix sum and writes to disjoint output slices. The latter saves a read and write of the combined output but adds a pass over input if lengths were unknown. Time both passes and the merge. At low retention a second input scan can cost more traffic than copying the small output.
