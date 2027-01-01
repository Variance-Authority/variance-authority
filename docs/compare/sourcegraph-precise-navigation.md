# Why Sourcegraph falls back from precise to search-based navigation

Sourcegraph can answer "go to definition" and "find references" in two ways:
from an index made by a language indexer, or from a text search. The index
describes one revision of the code, so in the same file a function that only
moved can keep its precise answer, while a line you just edited may fall back to
search or have no answer. This page explains which of the two you are seeing,
and what to index to get precise results.

Written in December 2026 from public sources. Sourcegraph and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## `total()` moved and `tax()` is new

Compare a small file at two commits. The one on the left has an index, and the
one on the right, which you are browsing, has none of its own:

```text
indexed commit            the commit you browse
10  function total()      14  function total()     moved: position translated
11    return sum          15    return sum
                          16  function tax()       new: no position to translate
```

The index on the left comes from a language indexer, such as `scip-typescript`
or `scip-java`, which reads a checkout and writes a SCIP file. You upload that
file from your machine or CI, or Sourcegraph's auto-indexing runs the indexer
for you. Either way,
[the documentation](https://sourcegraph.com/docs/code-search/code-navigation/precise_code_navigation)
is explicit that an upload describes one project at one revision, not every file
and commit.

You often browse a commit that was never indexed, as on the right, and
Sourcegraph can then use the index from a nearby commit and translate the
positions. It can do that for `total()`, which is the same function four lines
lower. `tax()` has no line in the indexed commit to translate to, and a line you
changed may have none either. Navigation from such a line can be unavailable or
come from search, although the repository has an index.

## Which index is missing

A new line like `tax()` is the first row of this table. The other two rows are
about an index that was never made, or two that do not match:

| What you see | Likely reason | What to do |
| --- | --- | --- |
| Precise in old files, not in your branch's lines | The index is from an earlier commit | Index the branch's commit |
| Never precise in one package of a monorepo | That project was not indexed | Upload an index with that project's root |
| Precise inside a repository, not across two | Package names or versions do not match, or the other one has no index | Index both with compatible package information |

In all three rows the remedy is another index, and an index also needs the
project's dependencies and generated files at the time the indexer runs. This is
why the documentation recommends your own CI for a complex build.

## Tests that ran before `tax()` was written

With the branch's commit indexed, you can find the references to `tax()`. Which
tests ran it is a question for a record of a test run, and that record has the
same problem as the index, because it also belongs to one commit. Variance
Authority keeps the code that each test ran, and you ask it about a branch the
recorded run has not seen:

```bash
npm exec -- variance covering --since origin/main
```

It measures your changed lines from the commit the record was made at, then
[prints which text of each file the tests ran](../agent-code-review.md#ask-the-record-what-covered-the-change):
the text on disk, the text before your edit, or another text. Only the first is
evidence about your change.

There is no search to fall back to, and two answers must not be confused. "No
case covered this region" means that the run recorded the file and no test ran
those lines, which is a gap in the tests. When the record holds nothing for a
file, or there is no record, the answer says so, and it tells you nothing about
the tests until you run them with the recorder. The record does not contain a
symbol's references either, so for those you would still use code navigation.

## When Sourcegraph is the right place

Stay with Sourcegraph for questions that cross repositories, for browsing code
without a checkout, and for references in languages it has an indexer for. The
record answers one narrower question about one repository: which tests ran these
lines.

A change to a shared library can need both. If `total()` lived in one, precise
references would show the repositories that call it, and each repository's own
record would show which of its tests ran the code that makes the call. Both
answers still depend on when they were made. An index from before the edit can
place `total()` at line 14, but a precise answer for `tax()`, or evidence that a
test ran it, has to come from code that already contains it.
