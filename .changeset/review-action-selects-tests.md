---
'@variance-authority/cli': minor
---

`Variance-Authority/action/review` selects the test files a pull request needs
when `test` runs a wrapped suite with a restored recording. The job log prints
how many files it kept. Mainline pushes run the full suite by default. Pull
requests run the full suite by default when selection has no recording to read.
