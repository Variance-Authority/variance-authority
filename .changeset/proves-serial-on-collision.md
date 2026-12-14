---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`variance proves` runs its command one run at a time where its runs at once collide, as on a web server's fixed port or one build folder, and one run alone does not, so it judges those breaks rather than refusing them.
