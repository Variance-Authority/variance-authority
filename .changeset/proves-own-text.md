---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` judges a break only by a test that ran over the text of that break's own run. Runs of one command go at once, so a test could ask a server or read a build that another run made, and the kept verdict was about the wrong break. A break that no run judged so goes once more, alone, and where a server was up before the ask, each row says that nothing was judged and the next ask tries again.
