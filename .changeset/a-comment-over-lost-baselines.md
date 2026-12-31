---
"@variance-authority/cli": minor
---

`variance comment --lost-baselines <text>` prints your text at the top of a comment with new subjects, for a run that found no baselines although your repository recorded some.

The action passes it when the base branch's baselines are gone from the Actions cache. The comment then says what the failed check says, including how to record the baselines again, and it has no box: a tick there recorded images that nobody compared with anything, and the check passed. An older CLI writes the comment it wrote before.
