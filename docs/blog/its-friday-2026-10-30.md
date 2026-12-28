# It's Friday #6: When a test fails sometimes

A flaky test gives a particularly frustrating kind of information: the same case can fail and then pass, and the second result can overwrite the first. If the interesting evidence disappears with the failure, a green rerun tells very little about why it changed.

*Retrospective edition. Development through 2026-10-30; written later from the linked public record.*

## Keep both outcomes

[PR #842](https://github.com/Variance-Authority/variance-authority/pull/842) describes keeping different readings of a case across reruns over unchanged inputs, with a bounded number of distinct readings and counts for repeated ones. Its outcome comparison can then name regions associated with failing and passing readings, without requiring a separately taped story for every run.

```text
same case, unchanged inputs
   ├─ passing reading → recorded regions
   └─ failing reading → recorded regions
                       ↓
               compare the observations
```

The key phrase is “unchanged inputs.” If the source or setup differs, an apparent passing-versus-failing distinction may be explained by the changed environment rather than a flaky execution. The record identifies a test file's inputs by a digest derived from the source fingerprints of the modules it loaded or ran and from its declared preconditions.

## A difference is a lead

Suppose a failing reading reached one region and a passing reading did not. That difference narrows the investigation, but it does not prove that region caused the failure. Timing, shared state, a late event or an unrecorded external condition can connect the two in several ways.

This is why retaining the unsuccessful attempt matters even when the next attempt passes. A retry can make CI green, but the useful question is whether the retry also leaves enough information to explain the original failure. The development here points towards a record that can compare outcomes instead of merely choosing the last one.

## A separate view of test reach

[PR #690](https://github.com/Variance-Authority/variance-authority/pull/690) adds a fan-in reading: how many test files call into a region. A region reached by one test file and one reached by hundreds present different maintenance questions. The first may have a narrow witness; the second may select a very wide set of tests after an edit.

Fan-in is not a flakiness diagnosis, and a large number is not proof of strong assertions. Together with outcome comparisons, it offers another way to ask what a test run actually tells a developer and what it leaves to investigate.
