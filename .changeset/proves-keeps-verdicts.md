---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` keeps each verdict between asks of one test file under one command, keyed by what the run that gave it read: the broken region's text, the text of every region the judged test entered in its unbroken run, the module's own among them, and the test file's text. An ask runs a break only for the tests without a kept verdict, and runs nothing when none is left: asked twice over unchanged files, the second answer is the first, with no run, and says how many breaks it reused. An edit to a region no test entered keeps every verdict; an edit to one a test entered, or to the test file, runs that test's breaks again. The verdicts live under the record's cache root. `Protection` counts the breaks earlier asks answered in `reused`.
