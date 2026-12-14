---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": patch
---

`variance ask retried-tests` also lists the cases that passed in one run and threw in another over the same code, such as a test run again before any file it reads changed, read from the earlier runs the record already keeps of a case run again. Each names how many runs read each end and the `variance story --compare outcome` command that compares them. A case listed by its attempts is not listed twice; a record that kept no case run both ways says none, and one written before runs were kept prints no such list. `recordedAttempts` carries them as `ranBothWays`.
