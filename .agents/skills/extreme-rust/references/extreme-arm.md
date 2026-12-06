# Extreme Arm · Amazon Graviton CI

Read `uname -m`, `lscpu` and the job's CPU affinity. For a cgroup v2 job, resolve its cgroup via `/proc/self/cgroup` and the mount, then inspect `cpu.max`, `cpuset.cpus.effective` and `cpu.stat` there and any limiting ancestors. Quota divided by period gives CPU time per period in units of cores. Throttling deltas can explain a scaling plateau even when the VM exposes many CPUs.

**When stage one scans most of the input**, compare a safe byte-search baseline with a 16-byte NEON classifier over the same batches. Some Graviton generations expose SVE. Try a vector-length-agnostic predicated scan only when the running process exposes SVE and the toolchain or an available library supports it. Advance by the active vector length and predicate the tail. Compare emitted positions and malformed-input offsets across unaligned slices and chunk boundaries. Dispatch once per batch in a binary that must run across generations.

**When shuffling records dominates**, assign disjoint record-aligned input ranges and compact worker-local output. Compare a bulk concatenation with counting output per range, prefix-summing lengths and filling disjoint slices in input order. Charge the counting pass and final write to the candidate. Vary selectivity and batch size until the intermediate offsets and output cross cache capacity.

Sweep workers within the job's effective CPU budget. Run both binaries in the same CI job on the same corpus and alternate their order. Where available, use Linux perf counters for cycles/input byte and instructions/input byte. With restricted counters, report elapsed time, input GiB/s, output bytes and throttling deltas. Only attribute a bandwidth ceiling after comparison with a local streaming loop under the same quota.
