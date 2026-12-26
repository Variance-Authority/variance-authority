# Why Sourcegraph falls back from precise to search-based navigation

Sourcegraph can answer "go to definition" and "find references" in two ways:
from an index made by a language indexer, or from a text search. This page
explains which of them you are seeing, why the answer can change on a line you
just edited, and what to index to get precise results.

Written in December 2026 from public sources. Sourcegraph and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## An index belongs to one revision

For precise navigation, a language indexer such as `scip-typescript` or
`scip-java` reads a checkout and writes a SCIP file. You upload it from your
machine or CI, or Sourcegraph's auto-indexing runs the indexer for you.
[The documentation](https://sourcegraph.com/docs/code-search/code-navigation/precise_code_navigation)
is explicit that the upload describes one project at one revision, not every
file and commit.

You often browse a commit that has no index of its own. Sourcegraph can then
use an index from a nearby commit and translate the positions:

```text
indexed commit            the commit you browse
10  function total()      14  function total()     moved: position translated
11    return sum          15    return sum
                          16  function tax()       new: no position to translate
```

A changed line may have no translation. Navigation from it can be unavailable
or come from search, although the repository has an index.

## Find the reason for a search-based result

| What you see | Likely reason | What to do |
| --- | --- | --- |
| Precise in old files, not in your branch's lines | The index is from an earlier commit | Index the branch's commit |
| Never precise in one package of a monorepo | That project was not indexed | Upload an index with that project's root |
| Precise inside a repository, not across two | Package names or versions do not match, or the other one has no index | Index both with compatible package information |

An index also needs the project's dependencies and generated files at the time
the indexer runs. This is why the documentation recommends your own CI for a
complex build.

## The same problem, for test results

A record of a test run also belongs to one commit. Variance
Authority keeps the code that each test ran, and you ask it about
a branch the recorded run has not seen:

```bash
npm exec -- variance covering --since main
```

It measures your changed lines from the commit the record was made at, then
[prints which text of each file the tests ran](../agent-code-review.md#ask-the-record-what-covered-the-change):
the text on disk, the text before your edit, or another text. Only the first is
evidence about your change.

There is no search to fall back to, and two answers must not be confused. "No
case covered this region" means that the run recorded the file and no test ran
those lines: that is a gap in the tests. When the record holds nothing for a
file, or there is no record, the answer says so, and it tells you nothing about
the tests. Run them with the recorder first. For a symbol's references you would still use code navigation. The
record does not contain them.

## When Sourcegraph is the right place

Use Sourcegraph for questions that cross repositories, for browsing code without
a checkout, and for references in languages it has an indexer for. The record
answers one narrower question about one repository: which tests ran these lines.
A change to a shared library can need both. Precise references show the
repositories that call it, and each repository's own record shows which of its
tests ran the code that makes the call.
