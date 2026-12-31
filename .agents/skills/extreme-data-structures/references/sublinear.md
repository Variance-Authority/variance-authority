# Sublinear workflows

The target is work proportional to the change and the answer, not to the repository. An index with fast lookups does not deliver that alone: a linear step before or after the lookup sets the cost.

## Write the cost with three variables

Let `R` be everything stored, `Δ` what changed together with what that change affects, and `K` the size of the answer. Write each stage's cost in them, from process start to the last byte printed.

| Stage | Commonly hidden linear cost | Target |
| --- | --- | --- |
| Detect | stat or hash every path | `Δ`, from a change journal or a filesystem monitor. In git that takes both `core.fsmonitor` and `core.untrackedCache`, and it still reads the whole index (`docs/performance.md`) |
| Open | parse, checksum or deserialize the whole file | a fixed header and directory |
| Locate | build a map from the file at each start | a stored sorted table, `log R` probes |
| Invalidate | one global key for the whole index | the entries that read a changed fact |
| Compute | re-derive every output | affected outputs, with early cutoff |
| Answer | materialize every match, then slice | `K`, or a fixed page plus a count |
| Publish | rewrite the whole file | a segment of size `Δ`, with bounded merging |

The largest term is the workflow's complexity. Name any stage that stays linear, with its constant, and say at which `R` it leaves the budget. A small linear scan of flat bytes may beat every alternative at the supported size.

`Δ` can approach `R`: a branch switch changes many files, and a hub edit changes one that affects most of them. The incremental path must then cost close to a cold build, not a multiple of it. Do not add a second "rebuild everything" path to hide that.

## Techniques

**Record what each answer read.** Store the dependencies of a derived fact beside it: files, configuration, and the *absent* paths it probed. A later change invalidates exactly the entries whose read set it touches. Without absences, a new file that should shadow an old one is missed. The set costs space and slows the cold build, so report both beside the saving; Variance-Authority/variance-authority#3241 measured each.

**Cut off early.** When a recomputed value equals its predecessor, stop: its dependents are still valid. Compare a digest of the *output*, not of the input text, and cover every fact a dependent reads: a module's exported names are enough only for a dependent that reads nothing but the names. A dependent that reads types, values or bodies needs those in the digest, or its own finer dependency. Order the work so that dependents wait for that comparison.

**Carry, do not rebuild.** Copy unaffected blocks forward as bytes without decoding them. That saves decoding and deriving, while the write still follows `R`; only immutable segments with a small manifest make the write follow `Δ`. This needs identities that survive an unrelated edit; an ID assigned by position in a sorted list shifts everything after an insertion.

**Fix the answer's size.** Return top-k, a page, a count or a boundary. A bounded heap keeps `k` items over any number of matches. A count needs its own stored aggregate, or it scans what the page avoided. Bound only what a reader is shown, and state how much was left out: a set that another step consumes, such as a selection, stays complete.

**Precompute the merge, not the answer.** Store per-block aggregates (minimum, maximum, count, sketch) so that a query combines a few blocks. This requires an associative merge. Distinct counts, medians and set identity do not merge from their results alone; use a mergeable summary with a stated error, or keep the sets.

**Share the repeated set.** When many keys have the same posting list, store the list once and give the keys an ID. Measure the count of distinct sets as `R` grows; the saving disappears when nearly every set is unique. `docs/scale.md` has a measured case.

**Prune by block, and prove it.** Fences, zone maps and negative filters skip blocks only when values cluster. Report the share of blocks opened on the worst query, not the average.

**Bound the deferred work.** Overlays and tombstones move cost from write to read. State the amortized cost, the worst single operation, and who pays for the merge. A merge inside an interactive query is that query's latency.

## When it cannot be sublinear

An unindexed exact predicate has to look at every candidate. A fold is linear when no summary of it can be updated in less than linear time, or when one input can change every output. The summary may itself be large: an order-statistic tree keeps an exact median, and a count per value keeps an exact distinct count. In those cases reduce the constant: scan fewer bytes per item, scan once for all consumers, or move the scan to a stage nobody waits on. Then say that it is linear.

## Prove it

Run the growth experiment in `extreme-rust`'s `references/measurement.md`, § Scaling, with the counters this page is about: paths listed, entries invalidated, blocks decoded, rows materialized. Add the queries that defeat an index: the largest hub, a value with no matches, and one that matches everything.

Then compare the incremental result with a cold build after each transition that guide lists under "A small change triggers a whole fold or rebuild". Byte equality is the strongest check when the format is deterministic.
