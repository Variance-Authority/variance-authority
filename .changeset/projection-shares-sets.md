---
'@variance-authority/sense': patch
---

Reading a change's modules from a record whose regions share their case sets now shares each set's crossings and each region's kind, name and path as the whole read does, and carries each case's time and limit: on a record of 4,000 modules sharing 50 sets of 600 cases, a tenth of the modules takes 21 MB of heap instead of 481 MB, and all of them, which ran out of heap before, keep 18.5 MB after a collection, less than the 21.9 MB the whole read keeps.
