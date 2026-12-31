# Reviewing `@variance-authority/angular`

## Contracts

- **The author and the enclosing component are two answers.** Written in
  [README](README.md#what-you-get); pinned by
  [`src/adapter.test.ts`](src/adapter.test.ts) and
  [the Angular case](../../cases/angular-case/src/angular.chromium.test.ts).
- **An edit inside a component names that component, not the page that placed
  it.** Written in [README](README.md#what-you-get); pinned by
  [the Angular case](../../cases/angular-case/src/angular.chromium.test.ts).
- **A build that names nothing says so once, and the page is still read.**
  Written in [README](README.md#which-builds-name-their-components); pinned by
  [the Angular case](../../cases/angular-case/src/angular.chromium.test.ts).
- **An overlay is read with the part of the page that opened it, never its
  container.** Written in [README](README.md#limits); pinned by
  [the Angular case](../../cases/angular-case/src/angular.chromium.test.ts).
- **Only a block that loads on its own holds a capture.** Written in
  [README](README.md#limits); pinned by
  [`src/adapter.test.ts`](src/adapter.test.ts).
- **No Angular package is imported.** Written in
  [README](README.md#what-you-get).
