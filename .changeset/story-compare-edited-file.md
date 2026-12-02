---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance story --compare` no longer lists the regions of a file edited between the readings as differences when the record cannot name that file's regions on one of its texts: they ran on both sides, under two texts no region can be matched across. The comparison names each file the readings ran at more than one text of, in `edited` and on the line `edited between the readings: …`.
