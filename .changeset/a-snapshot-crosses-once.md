---
'@variance-authority/tribunal': patch
---

A push to a Tribunal on Cloudflare sends each subject's snapshot to the database once instead of twice, so a larger run fits the 32 MiB a database call may carry.
