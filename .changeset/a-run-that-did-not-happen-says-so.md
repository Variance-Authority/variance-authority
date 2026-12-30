---
"@variance-authority/cli": minor
---

A pull request whose run did not happen now says so. When the run exits `2` or
crashes, or an earlier step of the action fails, the action writes that no
verdict was reached and links the job whose log says why, in the same comment
the next run replaces. A step of your own that fails before the action still
leaves no comment, because the action never starts. Before, the check was red
and the pull request said nothing, or still showed an earlier run's pictures.
`variance comment --did-not-run` prints the text for any other poster.
