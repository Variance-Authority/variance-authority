---
'@variance-authority/angular': minor
'@variance-authority/route-collector': minor
'@variance-authority/core': minor
'@variance-authority/dom': patch
'@variance-authority/react': patch
---

The route collector reads Angular 20, 21 and 22 pages: a difference names the component that wrote the changed node, the components around it and the file it is declared in, an overlay is captured with the part of the page that opened it, and a page whose `@defer` block is still loading is refused by name. A production build is captured in full with an `angular-names-absent` warning naming the setting that keeps component names. When two frameworks share a page, both are asked at one moment whether it is still loading. A `FrameworkAdapter`'s `settled` is now one look, and `frameworks()` does the waiting: an adapter written outside this repository returns `{ present, pending, final, refusal }` at once, where it used to wait and return a promise. `SettleRequest` is no longer exported, because no adapter takes it now. `core/format` exports `awaitArrival()`, `arrivalReason()` and `parentAcross()`.
