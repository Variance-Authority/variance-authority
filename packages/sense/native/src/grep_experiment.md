# Grep filters: the experiment's protocol

Frozen in its own commit before any run, as part of the `ask grep` epic (#1981).
Nothing below changes after the first run. A change found necessary
during a run is written as an amendment at the end, with the reason, and
the runs before it are reported apart.

## Question

Which model lets `ask grep` find a name or a phrase written in any
notation, one edit off, in files the source index does not cover, while
reading fewer files than a plain scan? Faster, compact and reliable: no
file that holds the query is dropped.

## Corpora

Each corpus is checked out at a commit recorded with the run.

| Corpus | Checkout |
|---|---|
| this repository | this branch's tree |
| material-ui | `~/dev/material-ui`, HEAD |
| Kibana | `~/dev/kibana`, HEAD |

The files are every path `git ls-files` lists that is a regular file of at
most 1 MiB with no NUL byte in its first 8 KiB. Any text counts, not only
source: the task is "find anything, like any grep can".

## Queries

Queries come from two sources. Both are fixed before any filter runs.

**Sampled names.** For each corpus, 40 identifiers are sampled with the
xorshift seed `0x5eed`. Each holds two to four words split at case or
separators, and has at least 8 folded letters. The sampling reads only the
corpus, never a filter's answer. Each name is asked in five forms:

1. `exact`: the folded name (`loadUserById` → `loaduserbyid`).
2. `spaced`: its words with spaces (`load user by id`).
3. `deleted`: one letter deleted at a sampled position, at least 5 folded letters left.
4. `swapped`: one letter replaced at a sampled position.
5. `prefix`: the first two words only, folded (`loaduser`).

**Fixed phrases.** These are the same for every corpus, written as people
ask:

```text
hello world
load user
fetch data
is loading
error message
click handler
user id
submit form
dark mode
max retries
not found
render button
```

## Ground truth: the folded matcher with no filter

Text is folded per identifier. An identifier is a run of
`[A-Za-z0-9_$-]`. Folding keeps only letters and digits, lowercased.

A query is split into words at spaces, and each word is folded. A line
matches when every word of the query occurs in it, in order. "Occurs"
means one of two things:

- the word is a substring of the concatenation of the line's folded
  identifiers;
- with one edit allowed, the word is within Levenshtein distance 1 of a
  substring of that concatenation. One edit is allowed for a word of 5
  folded letters or more, and only in the `deleted` and `swapped` forms
  and the fixed phrases.

A file matches when one of its lines does. The ground truth for a query is
the set of files this scan matches when it reads every file.

## Filters, each beside no filter

Each filter is built over every file of the corpus, from the same fold as
the ground truth. Its trigrams run along each line's concatenation of
folded identifiers. They cross from one identifier to the next within a
line, never from one line to the next. A query passes a file
when every query word of at least 3 folded letters passes on its own. A
word shorter than that asks nothing.

| Id | Model |
|---|---|
| `none` | every file is read |
| `tri8` | per-file Bloom filter of folded trigrams, 8 bits per distinct gram, 2 probes, power-of-two size (`grep_signature.rs`) |
| `tri4` | as `tri8`, 4 bits per gram |
| `tri-fixed` | per-file Bloom filter of folded trigrams in a fixed 512 bytes, as ugrep-indexer fixes its size by accuracy |
| `tri-dir` | one `tri8`-sized filter per directory over its files' grams (ugrep-indexer's granularity); a passing directory reads all its files |
| `words` | per-file Bloom filter of whole folded identifiers and their split words, 8 bits per word; a query word passes only when it is held whole, so it cannot pass a substring or an edit |

The threshold for a word of `m` folded letters with `k` edits is
`m − 2 − 3k` of its distinct trigrams (the q-gram lemma).

## Matchers

Matchers run over the files a filter passes.

| Id | Model |
|---|---|
| `folded` | the ground-truth matcher above |
| `rg` | `grep-regex`/`grep-searcher` with a pattern generated from the query: each word's letters joined by `[_$-]?`, case-insensitive, words joined by `.*?`; the edit forms as an alternation of the word's one-deletion and one-wildcard variants |
| `frizbee` | `neo_frizbee` (fff's matcher) scoring each line against the query; a line matches above its default minimum score |

`rg` and `frizbee` are each compared against `folded`, and their
disagreements are listed by kind.

## Measures

The following are recorded per corpus, per filter and per query form:

- index bytes in total, and as a share of the text's bytes;
- build time over every file, warm page cache, on one thread and on all
  threads;
- filter time per query;
- recall: the share of ground-truth files the filter passes. Anything
  under 1 is a defect of the filter;
- pass rate: the share of files in scope the filter passes;
- end-to-end time per query: filter, then read and match the passed files
  with `folded`, against `none` + `folded`.

Each timing is the median of 3 warm runs. `uptime`'s load average is
recorded before each corpus, and a corpus run under a load above the core
count is repeated later. The machine is recorded, and the figures are
published rounded.

## Decision, fixed now

A filter is eligible when its recall is 1 on every query. Among the
eligible filters, a filter wins when it meets both conditions:

- its median end-to-end time on Kibana is at most half of `none`'s;
- its index is at most 15% of the text's bytes.

Among the winners, the one with the smallest index ships through #1980. If
no filter wins, no filter ships, and #1980 is rescoped to the folded
matcher over every file.

Matchers are chosen separately. `rg` or `frizbee` replaces `folded` only if
it agrees with `folded` on every ground-truth file and is faster per byte.

## Amendments

None to the method. Notes written after the runs:

- `grep_signature.rs`, named in the `tri8` row, was removed after the runs.
  Every trigram filter was measured through the harness's own Bloom filter,
  with the same hash and sizing.
- The first run's `rg` matcher used the `regex` crate rather than
  `grep-regex`/`grep-searcher`, as the Matchers table names. It was
  corrected, and the matchers alone were run again. The journal reports the
  corrected run.
- The sampler keeps its own word splitter, which splits at case and
  separators as this protocol says. `help_search.rs`'s splitter also splits
  at a digit. Sampled with it, the candidate names differ by ~700 on this
  repository, ~6,200 on material-ui and ~37,000 on Kibana, and none of the
  40 sampled names stays on any corpus: the switch would replace the
  frozen query set, not refine it.
- `ask grep`'s matcher and searcher are now built by `help_grep.rs`'s own
  functions, which the harness calls. The options are the ones the
  corrected run used.
- A word of exactly 64 letters now keeps its one edit, as the protocol
  allows; the harness had treated it as exact. No sampled query on any
  corpus holds a word of 64 letters or more, so no figure changes.
