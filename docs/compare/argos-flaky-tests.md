# How Argos detects a flaky screenshot

Argos gives every screenshot difference a fingerprint and counts how often the
same one returns in approved builds. A "Sale" badge that sometimes arrives after
the screenshot is taken is therefore marked as flaky when it is late again, and
not on its first day. This page follows that badge through one week, to show
what is counted and what a second reading in the same run can add.

Written in December 2026 from public sources. Argos and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The badge is late on Monday, and again on Tuesday

Say the badge is on a product page and waits for a request, so in some builds
the screenshot is taken before it arrives. On Monday, a build on `main` shows a
difference where the badge was. Argos stores a fingerprint made from the shape
of the changed area, but this is the first occurrence, so it is an ordinary
change.

On Tuesday the same shape appears again. The count for the last seven days is
now above one, so [Argos's flaky test
detection](https://argos-ci.com/docs/learn/reliability-and-flakiness/flaky-test-detection)
marks the change as flaky. If you turned on automatic ignoring, the change is
also ignored later that week, once it has occurred often enough. The default is
three times.

Both builds in this example are on `main` for a reason. Only automatically
approved builds are counted, which normally means the builds of your main
branch. A pull request is a poor place to count, because its differences are
often intended. So if nothing is ever marked as flaky, check that builds on your
main branch are approved automatically: without them Argos has nothing to count.

## When the shape is not the same twice

The badge was recognised on Tuesday because it left the same shape as on Monday.
The fingerprint describes changed pixels, and three results follow from that:

- if the flake changes a different area each time, such as an animation caught
  at a random moment, the shapes may never match, and the count stays low;
- new diff settings can produce new fingerprints, so the count can start again;
- an ignored change belongs to one screenshot and one fingerprint, so a
  different change in the same screenshot is still shown to you.

An ignored change is still counted, so you can see whether it has stopped, and
remove the rule.

## What could be known on Monday

The count needs Tuesday, because a change is marked only when it has occurred
more than once. Variance Authority can compare a page with itself in the first
run. When a story or a page has changed, the run [collects it a second
time](../flakiness.md#what-still-gets-through-and-how-it-is-found) from the same
code. If the two readings differ, the result is `unstable`, and the
report names the component and the kind of difference. For a page that prints
the time, it looks like this:

```text
[unstable] story:checkout--summary: … differ: Clock (content)
```

`content` means that the text differed. No history is needed, so a clock is
named in the first run where it changes the page. An unstable image also cannot
be accepted as the new baseline.

The clock is an easy case for this method, and the badge is a harder one. Two
readings can agree by luck: the badge may be late on both, and then the change
looks like a real one. For a page that is wrong only now and then, a week of
counting is the stronger evidence.

The second reading also costs time, although only for pages that changed. And it
ignores nothing: you repair the cause, or write [an ignore
rule](../ignores.md#by-shape--a-fingerprint). That rule can use a fingerprint
too, computed with the open-source [method that Argos
published](https://github.com/argos-ci/mask-fingerprint).

## When to stay with Argos, and when to read twice

The choice depends on how often your pages go wrong, and on how many builds
Argos has to count:

| Your situation | Use |
|---|---|
| Rare flakes, many builds each day | Argos. Its count grows quickly |
| You want known noise ignored without writing a rule | Argos, with automatic ignoring |
| You want hosted review and no storage to run | Argos |
| The same few pages differ in almost every run, and nobody knows why | A second reading, because it names the component |
| Few builds on the main branch | A second reading. A count needs repeated builds |

A cause that you can remove needs neither. Freeze the clock, wait for the font,
and seed the random numbers before you count anything.

For a badge that is late only in some builds, Monday's difference looks like any
other change, and a second reading may miss it too. It is the same shape,
returning on Tuesday, that marks it as flaky.
