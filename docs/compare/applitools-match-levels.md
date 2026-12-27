# Applitools match levels: what each one ignores on a page with changing data

An Applitools match level decides which differences count when a page is
compared with its baseline. On an order page with a heading, an order date, and
a list of recommended products that changes every hour, the heading should never
change by itself, while the other two will, so no single level suits all three.
A level can be set for a whole test or for one region, and it helps to know what
each one ignores, because a level can also hide a real defect.

Written in December 2026 from public sources. Applitools and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What each level would miss

To choose a level for each part of that page, read the last column first: it
says what you would not be told.

| Level | Reports | Does not report |
|---|---|---|
| Exact | Any changed pixel | Nothing. Applitools advises against it |
| Strict | Changes a person would see | Rendering noise |
| Ignore Colors | Changes in text and position | Changes in colour |
| Dynamic | The same as Strict | Text that still fits its pattern, such as a date or an amount |
| Layout | Elements that are missing or out of place | Different text, pictures and colours |

Dynamic is for web pages only, and it is the default there with a recent SDK.
Its patterns, and the platforms that support them, are listed in the
[match level reference](https://applitools.com/docs/eyes/concepts/working-with-eyes/match-levels).

## The heading, the date and the recommendations

Each part of the order page changes in its own way, so each gets its own answer:

- **The heading** should stay as it is, so Strict and Dynamic both work.
- **The date** changes every day, but it is always a date. Dynamic accepts
  tomorrow's date and still reports the word "undefined" in its place, where
  Layout would accept both.
- **The recommendations** have new names and pictures each time, which only
  Layout accepts. It still reports a card that disappeared.

Layout on the whole page would accept all of these changes, but it would also
ignore a different text in the heading. The same applies to translated pages:
Layout can confirm that the German page has the structure of the English one,
but not that each paragraph is the right one. So start with the level that
ignores least, and give a region a wider one when you know why it changes.

Where you set the level matters too, because one that is set in the test code
cannot be changed later in the Test Manager. If reviewers should adjust levels,
leave them out of the code.

## The same page, compared by its DOM

Applitools applies its levels to images. Variance Authority decides from the
page itself: it stores the boxes, styles, text and accessibility names behind
each picture, and a [sensitivity level](../sensitivity.md#levels) names which of
those must stay the same.

| | Text differs | Box moved by 1px | Colour differs |
|---|---|---|---|
| `strict` | reported | reported | reported |
| `layout` | absorbed | reported | absorbed |
| `content` | reported | absorbed | absorbed |

The table changes one thing at a time. In practice a longer text also makes its
box wider, and the text of a button is also its accessible name, so `layout`
reports both of those. It has no tolerance either: a box that moves by one pixel
is reported.

Every relaxed level is a rule in the config, with a written reason and a list of
the pages it applies to. The run prints how many differences each rule absorbed,
and marks a rule that no longer absorbs anything.

Applied to the order page, these rules have limits of their own:

- **A rule covers a whole story or page**, not one region of it, so the heading,
  the date and the recommendations would share one level.
- **There is nothing like Dynamic**: no level accepts "any date". You would give
  the test a fixed date, or
  [ignore the element](../ignores.md#by-place--a-selector).
- **The page has to be available as a page**, with its DOM. A picture alone
  cannot be sorted this way.

## Where Applitools is the better fit

Fixing the date is only an option when the page's data is yours to set, and not
everything you test is a page with a DOM. Stay with Applitools when:

- **You cannot control the data**, for example on a live site.
- **You compare different languages, browsers or screen sizes** with one
  baseline. Layout is meant for this.
- **You test things that are not web pages**, such as native applications.
- **Your reviewers choose levels themselves** and look at the effect before they
  save.

If you do control the data, fix it first. On an order page with a fixed date,
the date no longer changes by itself, so like the heading it needs no special
level in either tool.
