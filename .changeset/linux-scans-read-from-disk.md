---
"@variance-authority/sense": patch
---

On Linux, a scan reads every file off the disk and never opens git's object store. On GitHub's hosted Linux runners a file out of the store parses in what the same file off a warm page cache takes, within 2 µs either way, so opening the store at 3,000 files read cost 0.8% to 2.7% of the read and earned none of it back. On macOS and every other platform a scan still opens the store once its reads reach 3,000 files, and `ask grep` keeps its store everywhere.
