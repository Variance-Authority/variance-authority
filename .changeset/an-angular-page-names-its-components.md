---
'@variance-authority/angular': minor
'@variance-authority/route-collector': minor
'@variance-authority/core': minor
'@variance-authority/dom': patch
---

The route collector reads Angular 20, 21 and 22 pages: a difference names the component that wrote the changed node, the components around it and the file it is declared in, an overlay is captured with the part of the page that opened it, and a page whose `@defer` block is still loading is refused by name. A production build is captured in full with an `angular-names-absent` warning naming the setting that keeps component names. Where another framework has already mounted the page, an Angular application on it is still waited for while a script it asked for is arriving. `core/format` exports `arrivalReason()`, the sentence a wait is reported with, for a framework whose loading parts are not a `<Suspense>`.
