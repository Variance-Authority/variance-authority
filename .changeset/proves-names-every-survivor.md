---
"@variance-authority/cli": minor
---

`variance proves` names every test that survived a break once, below the rows, under `Tests that survived a break`: the test file from the repository root and the test's name as its runner gives it, with how many of the breaks that judged it it survived, the most first. Before, each row named its first three survivors joined by `; ` and counted the rest, so a survivor past the third was named nowhere and an agent rebuilt its name by hand.
