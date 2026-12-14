---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": patch
---

A case its runner retried keeps what each attempt reached as a reading of its own, under Vitest, Jest and Playwright, so `variance story --compare outcome` compares the attempt that threw with the one that passed from one run. `variance ask retried-tests` lists under a case's attempts what told them apart: a region only the attempts that threw reached, one only those that passed reached, or one reached from another test line, with the command that lists them all. Attempts that reached the same code say so and name `VARIANCE_AUTHORITY_STORY=1`. `RetriedCase` carries the comparison as `compared`. A case run once keeps nothing more.
