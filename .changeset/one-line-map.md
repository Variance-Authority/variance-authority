---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

An edit's lines are placed by one reading of its hunks, in the native addon. `review`, `covering`, `grow` and `variance unmerged` had a second one in JavaScript, which read every hunk again for every region. Pairing the regions of a changed file with its record, naming the regions a change lands in, and naming the changed lines no region holds now take time in proportion to the file and the edit; finding the lines two changes share reads fewer of them. Pairing 20,000 regions of one name took 4.6 s and takes 0.04 s.

A region recorded as ending above its start holds its first line in every answer: `covering` names it and its cases for a change to that line, `grow` counts the change as one to it, and its cases stay with it when an edit elsewhere moves it.
