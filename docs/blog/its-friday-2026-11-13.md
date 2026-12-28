# It's Friday #8: A queue that remembers

A merge queue exists to test a combination of changes before it lands. It can also end up repeating work that has already tested exactly the same tree. The week's queue work asks a narrower question than “can tests be skipped?”: what, precisely, has already been tested, and what evidence must arrive before a result is accepted?

*Retrospective edition. Development through 2026-11-13; written later from the linked public record.*

## The same tree can arrive by two paths

A pull request may be up to date with main. In that case, the merge queue can construct a tree identical to the pull request head. [PR #1284](https://github.com/Variance-Authority/variance-authority/pull/1284) describes reusing a pull request's tested work for a clean matching tree. Its evidence includes repository queue runs where the trees were byte-identical; that is a measurement of those runs, not a promise that every queue entry has the same shape.

```text
pull request checks ──→ tested tree
                            │
merge queue candidate ──────┘  same tree: reuse may be possible
```

A matching tree is meaningful because it identifies the code being tested. The result still needs to be tied to the relevant selection and run; a green label on an unrelated revision is not the same evidence.

## Missing work cannot be a visual difference

A related handoff appears in [PR #1170](https://github.com/Variance-Authority/variance-authority/pull/1170). A sharded visual review needs reports from every expected shard. The PR describes a failure mode where a shard that did not upload could leave its subjects looking like a visual change instead of an incomplete run. Its solution makes report readers refuse an incomplete set before merging the reports.

The distinction is practical: “the page changed” asks a person to review an image; “a shard is missing” asks the system to complete or diagnose a run. Presenting one as the other sends someone down the wrong path.

## Observation beyond automated tests

[PR #1292](https://github.com/Variance-Authority/variance-authority/pull/1292) explores a different source of evidence: requests made while a person uses a running application by hand. It describes a watcher listing what each such request ran, separate from requests driven by tests. This does not automatically make a manual interaction reusable queue evidence. It extends what can be observed and raises a familiar next question: which execution produced a reading, and what decision is that reading fit to support?
