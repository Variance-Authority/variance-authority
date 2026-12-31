---
'@variance-authority/vue': minor
'@variance-authority/core': minor
'@variance-authority/route-collector': minor
'@variance-authority/dom': patch
'@variance-authority/react': patch
'@variance-authority/playwright': patch
---

A route rendered by Vue 3 is reviewed by component: a difference names the component that owns it and, from a development build, its `.vue` file. Teleported content is captured with the component that opened it, and a route whose `<Suspense>` is still waiting is refused, naming the component.

A framework adapter you wrote for `frameworks` changes with it: `settled` now looks once, without waiting, and returns `{ present, pending, final, refusal }`, where `refusal(waitedMs)` gives the sentence. `frameworks` does the waiting, so `SettleRequest` is gone.
