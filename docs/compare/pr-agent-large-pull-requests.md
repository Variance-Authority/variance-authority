# What PR-Agent leaves out of a large pull request

PR-Agent, the open-source reviewer that Qodo started, sends your pull request to
a language model in one prompt. A large pull request does not fit, so part of it
is left out. This page shows what is removed first, how to notice it, and how to
make sure that the important files are read.

Written in December 2026 from public sources. PR-Agent and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The order in which files are added

The project documents its [compression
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

An example with a limit that fits about 9,000 tokens of patches:

| File | Patch size | In the prompt |
| --- | --- | --- |
| `src/generated/client.ts` | 6,000 | Whole patch |
| `src/pages/Orders.tsx` | 2,500 | Whole patch |
| `src/auth/session.ts` | 900 | Name only |
| `scripts/migrate.py` | 300 | Whole patch |

After the first two files, 500 tokens are left: too few for `session.ts`, enough
for the script. The 900 tokens in `session.ts` may be the risky part, and
nothing in this order depends on that. A removed permission check has a similar
problem: if the hunk only deletes lines, it is not in the prompt.

## See what was left out

Look at the end of the review comment. When files did not fit, PR-Agent adds a
[**Review coverage** footer](https://docs.pr-agent.ai/commands/review/) that
names them, up to 50. No footer means that no file was dropped for space. The
footer does not mention files that PR-Agent filters out by type, or a hunk
removed because it only deletes lines.

## Make the important files fit

- Exclude generated files with the `[ignore]` patterns in the
  [configuration](https://docs.pr-agent.ai/usage-guide/additional_configurations/). In the table above, that alone
  makes room for everything else.
- Set `enable_large_pr_chunking = true` under `[pr_reviewer]`. It is off by
  default. The diff is then reviewed in up to three parts and the results are
  merged, for about three times the cost. The footer names what still did not
  fit.
- Split the pull request. Two that fit get two complete reviews.
- Do not read "no issues found" as a statement about a file in the footer.

## Choose what a person reads first

When files are still left out, somebody has to read them. Size is a poor guide
for that person too. Another order is to start with changed code that no test
has run, because nothing has checked it yet.

Variance Authority records which code each test ran and prints
that list for a branch:

```bash
npm exec -- variance review --since origin/main --format handover
```

Changed functions with code that no case ran come first, then those whose tests
are far away in the imports. A long list is cut here as well: after twelve lines
the rest is only counted. `variance covering --since main` prints
[every changed region](../agent-code-review.md#ask-the-record-what-covered-the-change).

This is an order for reading, not a review. It does not find a bug, and a
well-tested file can still contain a design mistake. Read the deletions as well.
The list needs [a recorded
run](../test-level-coverage.md) of your suite.

## When you can ignore all this

Most pull requests fit in the prompt, and then PR-Agent sees every code change
in them. If yours usually do, a second list adds little. Keep it for the
migration or the dependency upgrade that touches 80 files, where somebody has to
decide which ten to open.
