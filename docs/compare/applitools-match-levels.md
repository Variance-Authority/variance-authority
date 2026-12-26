# Applitools match levels: what each one ignores

A match level tells Applitools which differences count when it compares a page
with its baseline. The level can be set for a whole test or for one region. This
page lists what each level ignores, shows how to choose one for a page with
changing data, and explains where a level can hide a real defect.

Written in December 2026 from public sources. Applitools and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The levels, by what they stop reporting

| Level | Reports | Does not report |
|---|---|---|
| Exact | Any changed pixel | Nothing. Applitools advises against it |
| Strict | Changes a person would see | Rendering noise |
| Ignore Colors | Changes in text and position | Changes in colour |
| Dynamic | The same as Strict | Text that still fits its pattern, such as a date or an amount |
| Layout | Elements that are missing or out of place | Different text, pictures and colours |

The [match level reference](https://applitools.com/docs/eyes/concepts/working-with-eyes/match-levels)
lists the Dynamic patterns and says which platforms support them. Dynamic is for
web pages only, and it is the default there with a recent SDK.

## One order page, three regions

An order page has a heading, an order date, and a list of recommended products
that changes every hour.

- **The heading** should never change by itself. Strict or Dynamic both work.
- **The date** changes every day, but it is always a date. Dynamic accepts
  tomorrow's date and still reports the word "undefined" in its place. Layout
  would accept both.
- **The recommendations** have new names and pictures each time. Only Layout
  accepts that. It still reports a card that disappeared.

So start with the level that ignores least, and give a region a wider one when
you know why it changes. A wide level on the whole page also ignores the
heading. The same applies to translated pages: Layout can confirm that the
German page has the structure of the English one, but not that each paragraph is
the right one.

A level that is set in the test code cannot be changed later in the Test
Manager. If reviewers should adjust levels, leave them out of the code.

## Sorting differences without looking at the picture

Applitools applies its levels to images. Variance Authority
decides from the page itself: it stores the boxes, styles, text and
accessibility names behind each picture, and a
[sensitivity level](../sensitivity.md#levels) names which of those must stay the
same.

| | Text differs | Box moved by 1px | Colour differs |
|---|---|---|---|
| `strict` | reported | reported | reported |
| `layout` | absorbed | reported | absorbed |
| `content` | reported | absorbed | absorbed |

The table changes one thing at a time. In practice a longer text also makes its
box wider, and the text of a button is also its accessible name. `layout`
reports both of those.

Two things are different in use. `layout` has no tolerance: a box that moves by
one pixel is reported. And every relaxed level is a rule in the config with a
written reason and a list of the pages it applies to. The run prints how many
differences each rule absorbed, and marks a rule that no longer absorbs
anything.

A rule applies to a whole story or page, not to one region of it. There is
nothing like Dynamic: no level accepts "any date". You would give the test a
fixed date, or [ignore the element](../ignores.md#by-place--a-selector). And the
page has to be available as a page, with its DOM. A picture alone cannot be
sorted this way.

## Where Applitools is the better fit

- **You cannot control the data**, for example on a live site.
- **You compare different languages, browsers or screen sizes** with one
  baseline. Layout is meant for this.
- **You test things that are not web pages**, such as native applications.
- **Your reviewers choose levels themselves** and look at the effect before they
  save.

If you do control the data, fix it first. A page with a fixed date needs no
special level in either tool.
