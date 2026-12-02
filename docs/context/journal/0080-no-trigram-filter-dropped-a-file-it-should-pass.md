# No trigram filter dropped a file it should pass

**Date:** 2026-12-02

`ask grep` matches bytes. `loaduser` never reaches `LoadUser`,
`load_user_by_id` or `loadUsr`, and the source index cannot help: it holds
declarations, not bodies. This experiment asked which model lets a grep
find a name or a phrase in any notation, one edit off, while reading fewer
files than a scan of everything. It is part of the `ask grep` epic (#1981).

The protocol, the query set and the decision rule were committed in
`35de56d5c` before any run, in
[`grep_experiment.md`](../../../packages/sense/native/src/grep_experiment.md).
The harness is in `grep_experiment.rs` and `grep_experiment_run.rs`, an
ignored test run by hand. There were no amendments.

## Setup

There were three corpora: this repository at `35de56d5c`, material-ui at
`8f19b1009b` and Kibana at `243e962bf8`. Each corpus was every tracked text
file of at most 1 MiB:

| Corpus | Files | Text |
|---|---|---|
| this repository | ~6k | ~43 MB |
| material-ui | ~40k | ~41 MB |
| Kibana | ~134k | ~680 MB |

Each corpus had 212 queries:

- 40 identifiers sampled from the corpus with a fixed seed, each asked in
  five forms: folded, spaced into words, one letter deleted, one letter
  replaced, and its first two words;
- 12 fixed phrases such as `hello world` and `render button`.

The ground truth is a scan of every file with the folded matcher: each
line's identifiers lowercased and run together, every query word found in
order, one edit allowed for a word of 5 letters or more in the edit forms.

The runs used an M4 Max with 16 threads. Timings are medians of three warm
runs. The load average stayed under the core count.

## Results

No trigram filter ever dropped a file the ground truth matched. Of 636
corpus-queries, every trigram variant had recall 1. The `words` filter
missed files in more than two thirds of its queries: a whole-word filter
cannot pass a substring or an edit.

On Kibana, where a scan of every file took ~5 s per query:

| Filter | Index, share of text | Files passed, median | End to end, median | Against `none` |
|---|---|---|---|---|
| `none` | 0 | 100% | ~5.2 s | 1 |
| `tri8` | ~16% | ~0.8% | ~23 ms | ~1/200 |
| `tri4` | ~8% | ~1% | ~25 ms | ~1/200 |
| `tri-fixed` (512 B per file) | ~10% | ~2% | ~39 ms | ~1/130 |
| `tri-dir` (per directory) | ~7% | ~18% | ~355 ms | ~1/15 |
| `words` | ~5% | — | — | misses files |

The index shares on the two smaller corpora:

| Filter | this repository | material-ui |
|---|---|---|
| `tri8` | ~20% | ~39% |
| `tri4` | ~10% | ~19% |
| `tri-fixed` | ~7% | ~50% |
| `tri-dir` | ~4% | ~4% |

material-ui's files are small. A per-file filter has a floor of one 64-bit
word, and the fixed 512 bytes outweighs most of these files.

Building any filter over every Kibana file took ~0.4–0.75 s on 16 threads
and ~5–7 s on one, folding included. Querying the filters took about 1 ms
for the per-file models and ~2 ms per directory.

## The decision the protocol fixed

Two conditions were fixed in advance: an end-to-end time on Kibana of at
most half of `none`'s, and an index of at most 15% of the text. Every
trigram model met the time bar many times over. On the index bar:

- `tri8` fails it on every corpus;
- `tri4` and `tri-fixed` pass on Kibana and fail on material-ui;
- `tri-dir` passes everywhere.

The smallest index among the winners is `tri-dir`, whether the index bar
is read on Kibana alone or on every corpus. **By the frozen rule,
`tri-dir` is the filter #1980 ships.**

The rule weighed bytes only after a coarse time bar. On Kibana, `tri4`
reads ~14 times faster than `tri-dir` (~25 ms against ~355 ms) for ~1.2
times the bytes. That trade-off is a finding for the next round, which
needs a rule fixed before it runs. It does not override this round's rule.

## What the forms say about query expansion

Exact, spaced and prefix forms pass under 3% of Kibana's files with a
per-file filter. Phrases pass about half. A word of 5 letters with one
edit allowed has 3 trigrams, and the q-gram lemma subtracts 3 for the
edit, so it asks nothing of the filter. `hello` in `hello world` therefore
passes every file. Short words need a different budget: no edit below 6
letters, or the two-edit-free pieces of the pigeonhole bound. This belongs
to the query expansion piece of the epic, not to the filter.

## The matchers

| Matcher | Files it missed against `folded` | Files it added | Time against `folded` on Kibana |
|---|---|---|---|
| `rg`, a generated pattern | in 85 of 212 queries | 0 | ~1.3× slower |
| `frizbee` (fff's matcher) | in 85 of 212 queries | ~2.4M across queries | ~2.4× slower |

`rg`'s misses are one kind. The folded matcher joins neighbouring
identifiers on a line, so `sliceloc` reaches `slice.loc` and `slice(loc)`.
The generated pattern allows only `_`, `$` and `-` between letters.

`frizbee` is a fuzzy subsequence scorer. It is built to rank a list, not
to decide whether a line holds a name, and as a file filter it passes
nearly everything. Neither matcher qualifies to replace `folded` under the
rule.

The folded matcher's own looseness shows in prose. With one edit, `sowtext`
reaches "its own text" in Markdown: the run-together line holds
`sowntext`. That looseness is the price of matching across identifiers. A
ranking that prefers matches within one identifier would put such hits
last.

## What this leaves

- #1980 builds `tri-dir`: one Bloom filter of folded trigrams per
  directory, 8 bits per gram, beside the folded matcher.
- The next round compares `tri-dir` with `tri4` under a rule that prices
  time and bytes together, fixed before it runs.
- Query expansion owns the edit budget for short words.
- The pack read (#1355) was not measured. Every read here came from the
  worktree's files in a warm page cache.
