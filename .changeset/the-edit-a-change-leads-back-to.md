---
'@variance-authority/cli': minor
'@variance-authority/report': minor
---

`variance comment --edits-file <path>` writes a comment for each edited file that
`variance run --against <ref>` followed to a changed component: the picture, the
component, how many subjects changed, and the imports between. At most three
files get one. The action posts them on the pull request's diff with
`comment-on-edits: 'true'`, and a later run edits them in place.

`@variance-authority/report` exports `trailsFromEdits`, the chain to each component
that starts at a changed file.
