# How Argos detects a flaky screenshot

Argos gives every screenshot difference a fingerprint and counts how often the
same one returns. A difference that keeps returning in approved builds is
marked as flaky. This page explains what is counted, why a new flaky test is not
marked on its first day, and what a second reading in the same run can add.

Written in December 2026 from public sources. Argos and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## One late badge, followed for a week

Say a product page has a "Sale" badge that waits for a request. In some builds
the screenshot is taken before the badge arrives. Follow it through
[Argos's flaky test detection](https://argos-ci.com/docs/learn/reliability-and-flakiness/flaky-test-detection):

- **Monday.** A build on `main` shows a difference where the badge was. Argos
  stores a fingerprint made from the shape of the changed area. This is the
  first occurrence, so it is an ordinary change.
- **Tuesday.** The same shape appears again. The count for the last seven days
  is now above one, and Argos marks the change as flaky.
- **Later that week.** If you turned on automatic ignoring, the change is
  ignored when it has occurred often enough. The default is three times.

Only automatically approved builds are counted, which normally means the builds
of your main branch. A pull request is a poor place to count, because its
differences are often intended.

## What the fingerprint can and cannot match

The fingerprint describes changed pixels. Three results follow from that:

- an ignored change belongs to one screenshot and one fingerprint. A different
  change in the same screenshot is still shown to you;
- if the flake changes a different area each time, such as an animation caught
  at a random moment, the shapes may never match, and the count stays low;
- new diff settings can produce new fingerprints, so the count can start again.

An ignored change is still counted. You can see whether it has stopped, and
remove the rule.

If nothing is ever marked as flaky, check that builds on your main branch are
approved automatically. Without them Argos has nothing to count.

## Asking on the first day

Variance Authority can compare a page with itself. When a story
or a page has changed, the run [collects it a second
time](../flakiness.md#what-still-gets-through-and-how-it-is-found) from the same
code. If the two readings differ, the result is `unstable`, and the report names
the component and the kind of difference. For a page that prints the time, it
looks like this:

```text
[unstable] story:checkout--summary: … differ: Clock (content)
```

`content` means that the text differed. No history is needed, so a clock is
named in the first run where it changes the page. An unstable image also cannot
be accepted as the new baseline.

Two readings can agree by luck. The late badge may arrive in time on both, and
then the change looks like a real one. For a page that is wrong only now and
then, a week of counting is the stronger evidence. The second reading also costs
time, although only for pages that changed. It ignores nothing: you repair the
cause, or write [an ignore rule](../ignores.md#by-shape--a-fingerprint). That
rule can use a fingerprint too, computed with the open-source [method that Argos
published](https://github.com/argos-ci/mask-fingerprint).

## Which one fits your flakes

| Your situation | Use |
|---|---|
| Rare flakes, many builds each day | Argos. Its count grows quickly |
| You want known noise ignored without writing a rule | Argos, with automatic ignoring |
| You want hosted review and no storage to run | Argos |
| The same few pages differ in almost every run, and nobody knows why | A second reading, because it names the component |
| Few builds on the main branch | A second reading. A count needs repeated builds |

A cause that you can remove needs neither. Freeze the clock, wait for the font,
and seed the random numbers before you count anything.
