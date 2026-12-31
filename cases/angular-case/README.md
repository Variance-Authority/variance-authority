# An Angular application, named by its components

An Angular 22 application compiled by Angular's own compiler, built once for
development and once for production, and captured by the
[route collector](../../packages/route-collector/README.md). It asks whether a
capture names the component and file behind each node, and what is left when the
build keeps no names.

## The files

- `fixture/` holds the application: a shop page with a card that projects
  content, a table that takes a template, a menu and a dialog from
  `@angular/cdk`, and a report behind `@defer`.
- `scripts/build.ts` compiles it and bundles it for development and production.
- `src/angular.chromium.test.ts` serves it and reads it.

## Run it

```bash
yarn vitest run --config vitest.chromium.config.mts cases/angular-case/src/angular.chromium.test.ts
```

## What it shows

- A node names its author, the components around it and the file its author is
  declared in. Projected content and a passed template name the page that wrote
  them, not the component that shows them.
- An edit to the card names the card as the cause, and not the table it pushed
  down the page.
- A menu placed at the end of the document is read with the part of the page
  that opened it and not with its neighbour. A dialog that a service opened,
  and what opens from inside it, are read with a part that holds the application.
  When the page holds two, that is the application it was opened in.
- A page whose `@defer` block is loading is refused, naming the block. It is
  recorded when loading is what was declared, and refused when it was declared
  and the page has finished. A block that waits for the visitor is finished.
- A production build is read in full, names nothing, and carries one warning
  naming the build setting that would.

## What it does not test

Server rendering and hydration, and Angular beside React. The compiler is run directly, so the Angular CLI's own build is
not covered.
