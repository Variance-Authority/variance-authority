---
'@variance-authority/cli': patch
---

A pull request cut from the mainline after its record was made no longer lists code another pull request merged. After `variance carry merge`, `carry restore` prints as `base` the commit where the head left the branch it targets, and the record is still restored from the commit it was made at. A `variance run --since` given that `base` leaves out the tests only the other pull requests' commits reach.
