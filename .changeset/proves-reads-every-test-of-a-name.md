---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` reads a break from every test that has the asked name: two tests of one name in a file, or one test that two projects run. Before, one of them answered for all. Now the test counts as failed when any of them failed, and as survived only when each is known to have passed. Under Jest, whose report does not say which of them failed, one whose body ran to its end reads `not judged`. Verdicts kept by an earlier version are asked again.
