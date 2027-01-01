# What PR-Agent leaves out of a large pull request

PR-Agent, the open-source reviewer that Qodo started, sends your pull request to
a language model in one prompt. A large pull request does not fit, so part of it
is left out, and that part can be a small change to `session.ts` while a
generated file goes in whole. This page follows such a case: what is removed
first, how to notice it, and how to make sure that the important files are read.

Written in December 2026 from public sources. PR-Agent and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Why `session.ts` is only a name in the prompt

Take a pull request that changes four files, and a limit that fits about 9,000
tokens of patches:

| File | Patch size | In the prompt |
| --- | --- | --- |
| `src/generated/client.ts` | 6,000 | Whole patch |
| `src/pages/Orders.tsx` | 2,500 | Whole patch |
| `src/auth/session.ts` | 900 | Name only |
| `scripts/migrate.py` | 300 | Whole patch |

The model gets all 6,000 tokens of the generated client, and of the session code
it gets the file name. The reason is the order in which files are added, which
the project documents as its [compression
strategy](https://docs.pr-agent.ai/core-abilities/compression_strategy/). When
everything fits, each patch is sent with a few extra lines around it. When it
does not, PR-Agent does this:

1. It leaves out binary files and files that are not code.
2. It groups the files by language, with the repository's main language first.
3. It removes hunks that only delete lines, and puts deleted files in a list.
4. Within a language it sorts files by size, the largest patch first.
5. It adds patches in that order. A patch that does not fit is skipped, and a
   smaller one after it can still go in. Skipped files appear by name only, and
   the names stop when there is no space.

So the generated client goes in first because it is the largest, and the orders
page follows it. That leaves 500 tokens, which is too few for `session.ts` but
enough for the script after it. The 900 tokens in `session.ts` may be the risky
part, and nothing in this order depends on that. A removed permission check has
a similar problem, because if the hunk only deletes lines, step 3 has already
taken it out of the prompt.

## Where the review names the skipped file

You do not have to work this out from patch sizes. When files did not fit,
PR-Agent adds a [**Review coverage**
footer](https://docs.pr-agent.ai/commands/review/) at the end of the review
comment and names them there, up to 50. In the example, that is where you would
look for `session.ts`, and a "no issues found" above the footer says nothing
about a file named in it.

The footer is on by default, and
[`enable_review_coverage_footer`](https://docs.pr-agent.ai/usage-guide/configuration_reference/)
switches it off, so check that setting before you read anything into its
absence. With it on, no footer means that no file was dropped for space, which
is less than saying that everything was read. The footer does not mention files
that PR-Agent filters out by type, or a hunk removed because it only deletes
lines, so the removed permission check would not show up here either.

## Making room for `session.ts`

Once you know which file was skipped, there are three ways to get it into a
prompt:

- **Exclude generated files** with the `[ignore]` patterns in the
  [configuration](https://docs.pr-agent.ai/usage-guide/additional_configurations/).
  In the table above, that alone makes room for everything else.
- **Let PR-Agent use more than one prompt.** Set
  `enable_large_pr_chunking = true` under `[pr_reviewer]`, which is off by
  default. The diff is then reviewed in up to three parts and the results are
  merged, for about three times the cost. The footer names what still did not
  fit.
- **Split the pull request**, because two that fit get two complete reviews.

## When a person has to read what is left

When a pull request is still too large after that, somebody has to read the
files that were left out. Size is a poor guide for that person too, since it
would put the generated client ahead of `session.ts` again. Another order is to
start with changed code that no test has run, because nothing has checked it
yet.

Variance Authority records which code each test ran and prints that list for a
branch:

```bash
npm exec -- variance review --since origin/main --format handover
```

Changed functions with code that no case ran come first, then those whose tests
are far away in the imports. A long list is cut here as well: after twelve lines
the rest is only counted. `variance covering --since origin/main` prints
[every changed region](../agent-code-review.md#ask-the-record-what-covered-the-change).

This is an order for reading, not a review. It needs [a recorded
run](../test-level-coverage.md) of your suite, it does not find a bug, and a
well-tested `session.ts` can still contain a design mistake. Read the deletions
as well.

## If your pull requests usually fit

Most pull requests fit in the prompt, and then PR-Agent sees every code change
in them. If yours usually do, a second list adds little. Keep it for the
migration or the dependency upgrade that touches 80 files, where somebody has to
decide which ten to open.

For a pull request like the one in the table, the footer comes first. If it
names `session.ts`, the review above it was written without those 900 tokens,
and you can make room for them or read them yourself.
