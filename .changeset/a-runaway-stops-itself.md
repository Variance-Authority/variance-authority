---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
"@variance-authority/help": patch
"@variance-authority/mcp": patch
---

`variance`, `variance-authority-help` and `variance-authority-mcp` now each watch their own memory, so a defect that grows without bound fails one command and leaves the machine running. This covers the standalone binary, its index worker, the Node entry and each process the Node entry relaunches. Past 10 GiB a process prints one warning on stderr, naming the command and the memory it holds. At 20 GiB it stops itself with exit 2, and the error names the limit and the memory it reached. `VARIANCE_AUTHORITY_MEMORY_LIMIT`, in MiB, moves the limit, and the warning moves with it at half. On macOS the guard counts compressed memory, on Linux resident and swapped memory, and on Windows it measures nothing yet.
