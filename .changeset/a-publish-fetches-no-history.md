---
"@variance-authority/store": patch
"@variance-authority/cli": patch
---

`variance share --publish` on a git share no longer slows down as the mainline's history grows. The push fetched one tree from the remote for each commit a ref there points at, such as a pull request's; now it fetches none of them.
