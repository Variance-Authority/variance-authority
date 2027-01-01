---
'@variance-authority/cli': minor
'@variance-authority/report': minor
---

`variance comment --edits-file <path>` writes a comment for each edited file that
`variance run --against <ref>` followed to a changed component: the picture, the
component, how many subjects changed, and the imports between. A file
with no picture gets none. It needs `--diff <path>`, the pull request's diff, for the
lines the comments go on. The action posts them on the pull request's diff, on at
most three files, and a later run edits them in place.

The action posts them by default in a job that already sets `against` and
`image-ref-prefix`, with `comment` on. Each comment opens a review conversation, so
none is added where GitHub says the base branch requires conversations to be
resolved before merging. `comment-on-edits: 'false'` turns them off, and `'true'`
posts them there too and warns about what the job lacks.

The action no longer overwrites a person's comment that quotes its hidden marker.

`@variance-authority/report` exports `reachedByEdit`, the components each
changed file leads to, with their chains.
`report.reach.directory` holds the run's directory from the top of the repository.
