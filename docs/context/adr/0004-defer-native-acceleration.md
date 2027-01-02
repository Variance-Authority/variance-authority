# ADR-0004 — Defer native (Rust) acceleration behind a measured gate

**Status:** accepted
**Date:** 2026-08-01

## Context

Two workloads in this system are plausibly native-shaped:

1. **Per-subject normalization + diff.** Tree walk, cascade resolution, canonical
   serialization, hash. Runs once per reachable subject per profile.
2. **Frequency signal processing (§5).** Per-node change frequency accumulated across
   builds, over hash streams, to identify chronically unstable regions. This is the
   "signals" workload, and it is the one that grows without bound:
   `subjects × nodes × builds`.

The stated risk (§10) is *normalization quality*, not throughput. A normalizer that
is fast and wrong fails; a normalizer that is slow and right passes. Optimizing
before the ruleset stabilizes also means rewriting the optimized artifact on every
ruleset change, and the ruleset churns hard while it stabilizes.

Principle 1 (cheapest-representation-first) makes the expensive stages run on a
*shrinking* subset: reachability culls most subjects, the structure+CSS digest culls
most of the remainder, and only the residue reaches semantic diff. The compute this
project performs is designed to be small.

## Decision

**No native code. The gate is a measurement, not an opinion.**

Native acceleration is admitted only when a recorded benchmark in
`docs/context/journal/` shows one of:

- **G1** — normalization + diff of a single subject exceeds **50 ms** at p95 on a
  realistic tree (≥2 000 nodes), *and* profiling attributes the majority to compute
  rather than to collector I/O or engine round-trips;
- **G2** — a frequency-stats rollup over **10⁵ subject-builds** exceeds **5 s**,
  making the incremental cost visible in CI wall time.

Until a gate fires, JS/TS only.

Native acceleration becoming necessary at current scale is evidence that the tiering
is not working; the correct response is to fix the tiering, not to make a broken tier
faster.

When a gate fires, the boundary is already drawn for it: `core` is pure data in /
pure data out (ADR-0001) — no DOM, no I/O, no async — which is exactly the shape that
ports to a native module behind an unchanged interface. The candidate order is:

1. canonical serialization + hashing (hot, trivially portable, no policy)
2. tree diff (hot, moderate)
3. frequency rollup (batch, embarrassingly parallel)

Cascade resolution and banding stay in TS regardless. They encode policy, and policy
must remain legible and cheap to change.

## Measured 2026-08-04 — neither gate has fired, and the ADR aimed right

[Journal 0016](../journal/0016-where-the-time-actually-goes.md) is the recorded
benchmark this decision asks for. Outcome:

- **G1 is grazed, not cleared.** Normalize + diff on a 2201-node tree is 42 ms
  at p50 and 48–51 ms at p95 across three trials, against a 50 ms threshold — a
  result inside its own noise band, which is not a gate firing. At 5501 nodes it
  is 121 ms, but ADR-0007 makes a subject a component tree and the cost model's
  warm capture figure is 7.5 ms.
- **G2 cannot be measured.** There is no frequency rollup, because
  `@variance-authority/history` still has no caller. A gate over a workload that
  never runs has not been checked, and must not be reported as passed.

Two things this ADR got right in advance are worth recording, because they made
the measurement actionable rather than merely interesting. Normalization cost is
**flat** in matched rules per node (1 → 6) and in custom properties (1 → 15), so
the work is per-node — allocation, tree walk, canonical serialization, hashing.
That is candidate 1 above, the half declared "hot, trivially portable, no
policy", and it is *not* cascade resolution, the half declared to stay in TS
regardless.

The finding that changes what anyone should do next is on the raster side and
this ADR did not anticipate it: **pixelmatch is 9% of a comparison.** Decoding
the two PNGs is 90%, and 43% of *that* is already native zlib. So the real
candidate is a PNG decoder, and the seam for it is `@variance-authority/png`.

**And the fastest one available is already running.** Chromium decodes a
1280×800 PNG in 12.4 ms against `pngjs`'s 24.7 ms — cold, distinct images, no
cache — off Node's main thread, and across a pool of pages it takes the
comparison stage from 57.3 ms per pair to 5.8 ms. `variance run` holds a
persistent Chromium already, renders the document in it, has it encode a PNG, and
then decodes that PNG in Node at half the speed of the process it came from.

That does not weaken this ADR, it vindicates the shape of it: the answer to "is
this too slow" was never a language, and here it is not even a dependency. What
it needs settled first is how a 1 MP mask crosses back when the farm design
returns an integer, whether two decoders agree byte for byte — a verdict that
depends on which decoder read the file is not deterministic, and determinism is
the product — and what the tribunal does, having no browser in reach. Those are
a spec's questions, not a patch's.

The larger win was structural and is already banked: spec 0011 item 0 made an
unchanged subject decode nothing at all, which is worth more than any constant
factor and is precisely the "fix the tiering" clause below.

## Measured 2026-09-12 — the record path has no gate, and did not need one

[Journal 0041](../journal/0041-what-a-rewrite-would-buy.md) reads the half of the
system neither gate above names. `sense` cuts a checkout into regions and writes
an index; G1 and G2 describe normalization, diff and rollup, so a question about
the record path had no threshold to fail against and was being argued from
opinion on both sides.

Profiled by ancestry rather than by the name on the frame — brotli surfaces as
`writeSync` with no url, and a name-keyed bucket reports the encoder's largest
native cost as half a per cent of it — `instrument` is 38.5% native at 82 ms over
this repository's own source, `encode` 40.0% at 1037 ms over a twenty-thousand
module index, `decode` 28.4%, and a ten-module merge 14.2%. A rewrite of every
line this project owns is bounded by those shares, and none of the four is an
order of magnitude.

Two real costs did come back, and the shape of this decision is why neither
needed native code. A hand-written SHA-256 stood where the platform's compiled
one was available: `core` implements the algorithm by hand because `propsDigest`
runs inside the page, and nothing in `sense` runs in a page. The parser was
already Rust; what cost was its JSON handoff, and the tree now crosses out of the
parser's own buffer. Both are measured against the path they replaced, by the
same script, because both of those paths are still in the tree and still run.

The second one should govern the next question of this kind. In that profile the
parser's native time and the deserialization of its output are the same size.
Every stage measured here ends by handing a large object graph to a JavaScript
caller, so a rewrite relocates that crossing rather than removing it — and the
crossing is the one cost this repository has now priced directly. Where the
remainder is large it is a format that makes a reader pay for everything to reach
anything, and lazy columns remove the work instead of performing it faster.

## Amended 2027-01-02 — the pixel judge is Rust, and no gate admitted it

Neither G1 nor G2 describes pixel comparison, and neither fired. Asked by the
owner, 2027-01-02: the pixel comparison is written in Rust, and its time is
recorded beside pixelmatch, odiff and iris. That is a product choice, and it is
recorded as one.

[Journal 0083](../journal/0083-the-pixel-judge-in-rust.md) holds what it bought.
Three properties keep the costs this ADR names from arriving with it:

- It is one WebAssembly module, committed and the same on every platform, so an
  install resolves no binary and a build needs no compiler.
- It is the only implementation of the scan, and of the distance the png package
  compares by. The TypeScript one is deleted, and parity is tested against
  `pixelmatch` itself. Raster's severity metric keeps its own distance, which
  treats translucent pixels differently.
- It holds no policy. Thresholds and grades are handed to it.

**Row pairing joined it the same day.** Asked by the owner, 2027-01-02: matching
the rows of two screenshots is written in Rust too. It is in the same module, its
TypeScript is deleted, and [journal 0084](../journal/0084-row-pairing-in-rust.md)
holds the time it took before and after. Which rows pair did not change. The
module is 52 KB instead of 7.

The gates stand for everything else, `core` included.

## What this forecloses

- Native code as an early differentiator or a performance claim in launch material.
  There is no measurement, so there is no claim.
- Any `core` API that is async or streaming "so it can be native later". Speculative
  accommodation is how interfaces rot. `core` stays synchronous and
  data-in/data-out because that is the *simplest* correct shape, and it happens to
  also be the portable one.
