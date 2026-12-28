# It's Friday #2: A record remembers its cases

Two tests can run the same function and still be answering very different questions. One might use a mocked network and another a real one; a retry might fail once and pass later. In the week ending 2 October, several changes made the identity and context of an individual test case more important to the record.

*Retrospective edition. Development through 2026-10-02; written later from the linked public record.*

## Coverage needs a companion

[PR #111](https://github.com/Variance-Authority/variance-authority/pull/111) put the case index into the same record as coverage. Its motivation was practical: a record is copied between worktrees, shared between machines and merged from shards. If the coverage moves but the case index does not, the association between a test and the code it ran becomes hard to trust.

```text
one recorded run
  ├─ regions and the cases that ran them
  ├─ what a case said it arranged
  └─ a visual journal, keyed by case and attempt
```

This diagram describes the relationship, not a file-format specification. The important unit is the case, and for a retried visual case the attempt matters too. Two observations with the same test title do not necessarily describe the same execution.

## The state around a test

[PR #115](https://github.com/Variance-Authority/variance-authority/pull/115) allowed a case to name preconditions such as a feature flag or network mode. That adds a question alongside “which test ran this function?”: “which test ran it under the state it declared?” The declaration is still what the test said it arranged; it is not independent proof that the code read that value.

[PR #116](https://github.com/Variance-Authority/variance-authority/pull/116) put an [Eyes](../eyes.md) journal—the record of addressed elements and their rendering components—beside the case index, keyed by case and attempt. Its description distinguishes a run that did not opt into Eyes from a watched case for which no journal arrived. That distinction matters: absence of a journal has more than one explanation.

## Where this could lead

Put together, the changes suggest a richer kind of test evidence: not just a list of covered lines, but a case, its declared setup and the visual interactions attributed to a particular attempt. A future reviewer could use that context to compare similar tests more carefully. The work in these PRs does not establish that every relevant state was captured or every retry can be explained; it establishes a more precise place to keep the evidence that was captured.
