---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance index` reads each workspace nested beneath the root once per run. Before, when several packages asked for one nested workspace's members at the same moment, as the code map's check that it still stands does on every run, each asking thread read the workspace's member list and every member's `package.json` itself. On a private product checkout with about 47 nested workspaces, that check falls from about 2.2–2.7 s to about 1.2–1.3 s on a run where nothing moved. The answers are unchanged.
