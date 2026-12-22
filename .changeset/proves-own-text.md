---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` judges a break only by a test that ran the broken region in the text of that break's own run. Runs of one command go at once, so a test could ask a server or read a build that another run made, and the kept verdict was about the wrong break. A break that no run judged so, or that hung beside other runs, goes once more, alone. A pass in a run of its own that never entered the region reads `not judged`, no longer `not reached`: another server may have answered it. Where a server was up before the ask, each row says that nothing was judged and the next ask tries again. A test that stops with nothing broken while runs go at once is asked once more alone before it is left out.
