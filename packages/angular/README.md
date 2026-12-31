<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/angular

> Read Angular provenance from rendered DOM nodes: the components that own a node, their inputs, overlays and deferred blocks, without importing Angular.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

## What you get

This package is how a capture of an Angular page names the component and the
source file behind a difference. For each element it answers:

- **the owner chain** — the components around the element, innermost first, each
  with a digest of its inputs;
- **the author** — the component whose template wrote the element. Content
  projected into a card sits inside the card and is written by the page that uses
  it. A component's own element, such as `<app-card>`, belongs to the component;
- **the source** — the file and line where the author's class is declared.
  Angular records that position and not the element's own line in the template.
  An element with no author gives the file of the nearest component around it.

For the page as a whole it answers two more questions: which overlays belong to
the part being captured, wherever in the document they were placed, and whether
a `@defer` block is still loading.

It reads what Angular publishes for its own developer tools. There is no
`import '@angular/core'` in its source, so it cannot pin or conflict with the
Angular your application ships.

## Install

You do not need to install it. The
[route collector](https://variance-authority.dev/reference/packages/route-collector)
carries it and reads Angular pages with no option to set.

Install it to build a page agent of your own:

```bash
npm install --save-dev @variance-authority/angular
```

## Add it to a page agent

`angularAdapter()` is one of the frameworks that `frameworks()`, from
[`@variance-authority/dom`](https://variance-authority.dev/reference/packages/dom),
joins into one. The first adapter that can answer names a node, and the page is
still loading while any of them says it is.

```ts
import { angularAdapter } from '@variance-authority/angular';
import { collect, frameworks } from '@variance-authority/dom';
import { reactAdapter } from '@variance-authority/react';

const framework = frameworks(reactAdapter(), angularAdapter());
const root = document.body;

await framework.mounted(root, { subjectId: 'home' });
// Waits until neither framework is loading, for five seconds at most.
const { refusal } = await framework.settled(root, { subjectId: 'home' });
if (refusal !== undefined) throw new Error(refusal);
```

## Which builds name their components

Names, inputs, overlays and `@defer` states come from Angular's debug functions,
which only some builds keep.

| Build | What a capture holds |
|---|---|
| Development, which `ng serve` makes | Everything above |
| Production with `optimization.scripts` set to `false` | Everything above |
| Production | The whole page, with no component on any node, and an `angular-names-absent` warning that names the setting |

Set the option in the build configuration that serves the page you capture, not
in the one you ship:

```json
{ "configurations": { "visual-review": { "optimization": { "scripts": false } } } }
```

It is read under Angular 20, 21 and 22.

## Limits

- **Only the route collector reads Angular pages.** The Storybook, Playwright
  and Vitest integrations do not.
- **A production page can be captured while it is still loading.** Its `@defer`
  blocks cannot be read, so one that is still loading is recorded as it
  stands. Name a `ready` selector for such a page.
- **An overlay opened by a service names no opener.** It is captured with a part
  of the page that contains the application's root element, and with no smaller
  part.
- **A block that waits for the visitor is a finished page.** `on interaction`,
  `on hover`, `on viewport` and `when` do not hold a capture. `on idle`,
  `on immediate` and `on timer` do, because they fire on their own.
- **A timed block needs a clock that moves.** Angular times `on timer`, and the
  `minimum` of `@placeholder` and `@loading`, by `Date`, which the route
  collector [holds still](https://variance-authority.dev/docs/stabilization) by
  default. Such a page is refused, and the refusal names `freeze-clock`. Leave
  it out of `stabilize`: `DEFAULT_STABILIZE.filter((id) => id !== 'freeze-clock')`.
- **A block with no `@loading` does not say when its code is on the way.**
  Angular reports it as not started. Once triggered by `on viewport` or `when`,
  it is recorded as it stands, and the same holds while the delay in
  `@loading (after …)` runs. An `on idle` block whose code fails to load, with no
  `@error`, is refused as still loading.
- **An application inside a shadow root is not recognised.** A page whose
  `<app-root>` stands in one is read as a page Angular did not render: its
  components are not named and a loading `@defer` block does not hold it.
- **Markup added through `innerHTML` has no author.** The components around it
  are still named.
- **Server markup that Angular never started in** names no component and carries
  an `angular-not-started` warning.

---

**[@variance-authority/angular](https://variance-authority.dev/reference/packages/angular)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/angular) · MIT
