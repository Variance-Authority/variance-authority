---
'@variance-authority/cli': minor
'@variance-authority/report': minor
---

`variance comment --edits-file <path>` writes a comment for each edited file that
`variance run --against <ref>` followed to a changed component: the picture, the
component, how many subjects changed, and the imports between. A file
with no picture gets none. It needs `--diff <path>`, the pull request's diff, for the
lines the comments go on. The action posts them on the pull request's diff with
`comment-on-edits: 'true'` and `image-ref-prefix`, on at most three files. A later
run edits them in place.

The action no longer overwrites a person's comment that quotes its hidden marker.

`@variance-authority/report` exports `reachedByEdit`, the components each
changed file leads to, with their chains.
`report.reach.directory` holds the run's directory from the top of the repository.
