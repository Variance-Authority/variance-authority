# What both sides recorded of an element

A `changed` subject keeps two records: what its baseline recorded, and what this
run did. `variance ask describe` prints them element by element, each side's
value as it was kept. The rows give no cause, no ranking and no verdict beyond
the one the run gave: you decide what a difference means for your task.

```bash
variance ask describe --subject checkout                      # how many elements each side recorded, and how to narrow
variance ask describe --subject checkout --element button     # one element, every field
variance ask describe --subject checkout --limit 10 --offset 10   # every row, a page at a time
```

`--element` is matched exactly, on either side, against an element's component,
tag, role, accessible name, alias, text, attribute value or path. Its component
is the one that wrote it or the nearest one around it, so the names in the
region list work here. A whole screen can be hundreds of kilobytes, so name an
element first.

The records are files beside the report. Accepting the change replaces the
baseline and leaves them, so the same question gives the same rows until the
next run writes its own.

## Read a row

An example, with most fields left out. A button's rule got more padding, and the
`--accent` token a new colour:

```
element: before 0/1, after 0/1
  tag: "button"
  name: "Pay now"
  style.padding-left: before "18px", after "24px"
  style.background-color: before "rgb(0 85 204 / 1)", after "rgb(10 122 61 / 1)"
  style.width: before "87.1406px", after "99.1406px"
  styleTokens.background: "--accent"
  styleProvenance.background: {"sheet":"https://app.test/theme.css","selector":".btn","tokenName":"--accent"}
  styleProvenance.padding-left: {"sheet":"https://app.test/theme.css","selector":".btn--primary"}
```

- **One value** means both sides recorded the same. `before X, after Y` means
  they differ.
- **`none`** means that side was recorded and has no such field, or no such
  element. **`not recorded`** means that side has no record to read, so
  nothing is known about the element there. The `RECORDED` line says why: the
  report names none, or the file it names is missing or unreadable.
- **The two paths** are positions, one per side. Elements are paired as the
  comparison pairs them, so one that gained a sibling before it is still one
  row, with a different path on each side: `element: before 0/1, after 0/2`.
  One whose role or accessible name changed can be two rows instead, one with
  `before none` and one with `after none`. Ask by its tag to see both.
- **The first row, `snapshot`,** holds what belongs to the whole subject: its
  profile, environment and hashes.
- **Order** is this run's elements in document order, then the ones only the
  baseline had.

## What the fields hold

| Field | What it is |
| --- | --- |
| `tag`, `attributes.*`, `text` | the markup, after ids became aliases. `class` is never kept |
| `role`, `name`, `description`, `state.*` | accessibility, worked out from the markup |
| `style.<property>` | the value the element ended with |
| `styleProvenance.<property>` | the rule that won on this element: its sheet and selector, `inline` for a `style` attribute, and the custom property its value used |
| `styleTokens.<property>`, `tokens.<name>` | which custom property drives the value, inherited ones included, and what that property resolved to |
| `rect.*` | the box, where the run had a layout engine |
| `provenance.*` | the components around it, and its source where the build kept it |
| `wiring.*`, `holding.*` | the hooks its component declares, and digests of what they held |
| `ignoredBy`, `ignoreSites` | the ignore rules that cover it |

Follow a value back through them:

- **From a value to its rule:** read `styleProvenance` under the same property.
  A rule is filed under the property it was written with, so the rule behind
  `background-color` may be under `background`.
- **No rule for the property** means no rule on this element was recorded for
  it. The value was inherited, came from the browser, or followed from layout,
  as `width` does above. For an inherited one, ask about the parent: its path is
  this path without the last step.
- **From a value to its token:** `styleTokens` names the custom property and
  `tokens` its value on each side. Same rule, same token, different token value:
  the token changed, as `--accent` did above.
- **Style unchanged and `rect` different:** something else shifted or resized it.
  Read its siblings and its parent.

## What the rows cannot tell you

- **The line in the stylesheet.** A rule is named by sheet and selector. Search
  your source for the selector, or for the custom property.
- **Where a custom property is defined.** The row names the property and the
  rule that used it, not the rule that set it.
- **The class list.** An edit that only renamed a class shows nothing here,
  apart from a selector that changed with it.
- **What the browser's accessibility tree held.** `variance run` records none.
  Roles and names here come from the markup.
- **That the rule on the before side is from the image's revision.** Sheets,
  selectors, token names, wiring, holdings and ignore rules are outside what a
  baseline is compared on. An edit that changes only those keeps the baseline,
  so its record can name a rule from before that edit. Check a selector that
  differs under an equal value against `git diff` before you call it part of
  this edit.

The rows hold the page's own text and accessible names. Treat them as you treat
the screenshots when a page shows private data.
