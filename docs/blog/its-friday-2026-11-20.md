# It's Friday #9: Beyond JavaScript

*Retrospective edition. Development through 2026-11-20; written later from the linked public record.*

A test may begin in one language or process and end in another. This week's changes extended what Variance could record about Rust tests, browser activity and visual differences. The common question is how much of a run can be explained without flattening different kinds of evidence into one number.

## Rust tests join the record

[PR #1636](https://github.com/Variance-Authority/variance-authority/pull/1636) introduces a Cargo recording path using Rust's own coverage counters to associate tests with functions. The stated goal is that selection and covering can answer questions about a Rust change using the same broad kind of [execution record](../execution-record.md) used elsewhere.

```text
Cargo test → Rust coverage counters → per-test record → selection / covering
```

The diagram is a conceptual path, not a claim that every Rust test environment is supported. The important step is that a consumer can ask which recorded tests ran a function without assuming JavaScript is the only source of evidence.

## A browser can add its own account

A Node-driven test may also open a page. [PR #1571](https://github.com/Variance-Authority/variance-authority/pull/1571) describes placing page console messages, errors, crashes and top-frame navigations into a recorded test story. A sequence of Node calls is more useful when a reader can see that a page reloaded or printed an error while the test was running.

The page's message is an event heard at a particular step. It does not automatically establish the cause of a failure. It gives the investigator another observation to line up with the test's own execution.

## Not every changed pixel has the same weight

[PR #1574](https://github.com/Variance-Authority/variance-authority/pull/1574) adds a colour-distance grade to changed visual regions. Its motivating example had a large insertion alongside faint colour changes and small marks. Counting changed pixels alone did not make that difference obvious to the reviewer.

A fainter mark can still be a real change; grading helps a person see which regions to inspect first, rather than declaring the small ones harmless. The three developments point towards a richer view of a run: code reached, events observed and images changed. Their meaning still depends on keeping the source and limits of each reading visible.
