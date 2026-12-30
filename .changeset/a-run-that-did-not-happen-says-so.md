---
"@variance-authority/cli": minor
---

A pull request whose run did not happen now says so. When the run exits `2`, or
the job stops before it, the action writes that no verdict was reached and links
the job whose log says why, in the same comment the next run replaces. Before,
the check was red and the pull request said nothing, or still showed an earlier
run's pictures. `variance comment --did-not-run` prints the text for any other
poster.
