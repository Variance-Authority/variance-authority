# Reviewing `@variance-authority/vue`

## Contracts

- **The component that wrote an element is told from the one that shows it.**
  Written in [README](README.md#what-you-get); pinned by
  [`src/adapter.test.ts`](src/adapter.test.ts).
- **A file is claimed only from a path the compiler wrote.** Written in
  [README](README.md#what-each-build-gives-you); pinned by
  [`src/adapter.test.ts`](src/adapter.test.ts).
- **Teleported content belongs to the element that opened it.** Pinned by
  [`src/adapter.test.ts`](src/adapter.test.ts).
- **Both waits answer the same way whether Vue is on the page.** Pinned by
  [`src/adapter.test.ts`](src/adapter.test.ts).
- **Vue is never imported.** Written in [README](README.md#install).
