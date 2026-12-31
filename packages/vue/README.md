<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/vue

> Read Vue 3 provenance from rendered DOM nodes: the components that enclose and wrote each one, teleported content and pending Suspense, without importing the app’s Vue.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

## What you get

`vueAdapter()` answers, for a page Vue 3 rendered:

- the **owner chain** of an element: the components enclosing it, innermost
  first, each with a digest of the props it was given;
- **`createdBy`**: the component whose template wrote the element. For slot
  content it is the component that filled the slot, not the one that shows it;
- the **`.vue` file** of each component, from a development build;
- the elements a component **teleported** out of its place in the document;
- whether a **`<Suspense>`** is still waiting, and which component it is in.

[`@variance-authority/route-collector`](https://variance-authority.dev/reference/packages/route-collector)
already uses it, and is the only collector that does: give that package the URL
of a Vue page and there is nothing here to install. Use this package directly
when you build a page agent of your own on
[`@variance-authority/dom`](https://variance-authority.dev/reference/packages/dom).

## Install

```bash
npm install --save-dev @variance-authority/vue @variance-authority/dom
```

Node 22 or later. `@variance-authority/core` comes with it. Vue is never
imported, so this package adds no second copy of it. Its tests run against
Vue 3.5.43.

## Use it in a page agent

The adapter runs in the page. Join it with the adapters of the other frameworks
your pages use:

```ts
import { collect, frameworks } from '@variance-authority/dom';
import { reactAdapter } from '@variance-authority/react';
import { vueAdapter, type VuePlace } from '@variance-authority/vue';

const places: VuePlace[] = [];
const framework = frameworks(reactAdapter(), vueAdapter({ places }));

const mounted = await framework.mounted(root, { subjectId });
const settled = await framework.settled(root, { subjectId });
if (settled.refusal !== undefined) throw new Error(settled.refusal);

const capture = collect(root, { ...options, ...framework.readers({}) });
```

Each element is named by the framework that rendered it, so one page can hold
both. `places` fills while the page is read: one `{ name, file, line }` for each
component that has a file.

## What each build gives you

| | Development build | Production build |
|---|---|---|
| Enclosing components and `createdBy` | yes | yes |
| Name of a `<script setup>` component | from its file name | from its file name |
| Name of any other component | its `name`, or its file name | its `name`, or `Anonymous` |
| The `.vue` file | yes | no |

## Limits

- **A file has no line of its own.** The compiler records which file a component
  is in, and not where in it an element is written. `line` is always 1.
- **Vue 3 only.** Vue 2 keeps its tree in another form, and its pages read as
  pages with no Vue on them.
- **`KeepAlive`, `Transition`, `TransitionGroup` and async wrappers are left
  out** of the owner chain, because they are Vue's and not yours.
- **Markup set with `v-html`** belongs to the component of the element that
  holds it.
- **An async component outside `<Suspense>` is not waited for.** Wait for an
  element it renders instead.
- **Props are compared, not listed.** A digest says that a component was given
  something different, and not which prop it was.

---

**[@variance-authority/vue](https://variance-authority.dev/reference/packages/vue)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/vue) · MIT
