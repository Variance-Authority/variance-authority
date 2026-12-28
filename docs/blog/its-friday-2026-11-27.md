# It's Friday #10: A record you can open

A test record is useful to a machine, but an engineer investigating a run often wants to browse it: the cases, files, timings and conditions in one place. This week brought a self-contained view, an export to a [trace](../trace.md) format, and a recording path for Python tests.

*Retrospective edition. Development through 2026-11-27; written later from the linked public record.*

## One run, one page

[PR #1823](https://github.com/Variance-Authority/variance-authority/pull/1823) describes [`variance view`](../view.md), a self-contained HTML page with the recorded run embedded in it. Its tabs include files, cases, modules, regions and preconditions, with links into the relevant records. A person can inspect what the recording contains without first setting up a separate server or account.

```text
recorded test run → self-contained page → cases, files, regions and context
```

A page is a presentation of what was recorded. It does not turn an unrecorded event into an observation, and a table of regions is not proof that each assertion checked their behaviour. Those limits travel with the data into a friendlier interface.

## A timeline has both facts and placements

[PR #1822](https://github.com/Variance-Authority/variance-authority/pull/1822) adds an [OTLP trace](../trace.md) export for a recorded run. The PR distinguishes file spans with recorded starts from case or phase positions derived from durations. Where a file has no recorded start, it has no corresponding span.

That distinction is useful in any timeline. A precise-looking bar can be placed because the event's start was observed, or because another value made a placement possible. Those are not the same claim. The export marks derived placements so a reader can tell the difference.

## Another language joins the picture

[PR #1905](https://github.com/Variance-Authority/variance-authority/pull/1905) adds a pytest recorder using CPython's `sys.monitoring`, with CPython 3.12 or newer as a stated requirement. The work gives Python test cases a route into the record; the view and trace work make records easier to inspect and exchange.

The potential direction is a common vocabulary for runs across different tools and languages. The difficult part is not making every run look identical. It is keeping the particular source, timing and scope of each observation intact when they are viewed together.
