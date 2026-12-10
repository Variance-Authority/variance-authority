# Concern

«service»

## Responsibility

Keeps what reviewers suspect about a **subject** — a title, a place on the
render, the evidence they pointed at and a hypothesis — and every step it takes
between open, investigating and resolved, or *noted* for a remark that asks for
nothing, apart from any **decision** on the same
subject.

## Bounded context

[Review](../../DOMAIN.md#review)

## Inputs and outputs

In: the picture it is about, as a side of a kept build or as the id of any picture still held, the subject, a title and the name of
the person raising it; optionally a region, evidence, a note, a hypothesis and
the state it starts in. A step takes the state it moves to and a name.

Out: the concern with its whole trail, the concerns standing on a subject or
seen in a build, the project's concerns a page at a time and by words, and a tally of a build's concerns by state.

## Depends on

- [`build-store`](../build-store/README.md) — the subject row a concern must be
  raised on, and the baseline's, so a concern cannot name a render nobody uploaded

## Used by

- [`review-router`](../review-router/README.md) — the concern routes
- [`review-surface`](../review-surface/README.md) — the notes card, the
  catalog item's notes, the notes page, and the count on a build's header

## Boundary

A concern never decides. An approval does not resolve one and a resolution does
not approve anything: a reviewer who accepted a baseline while still suspicious
of it has two answers, and folding them into one loses the doubt the moment the
baseline moves.

A concern is anchored to the subject, not to the build it was raised in. It is
shown with its trail on every later build that reports the subject, resolved or
not, and the retention sweep does not remove it — a suspicion that expired with
its build would be a suspicion nobody followed up. It copies the
commit, branch and picture it was raised on, because the sweep removes the build
that holds them. It does not keep the picture: retention is the deployment's, and
a region is a place on a picture that may be gone.

Raising and moving are the review credential's, as deciding is: a concern is
what a person wrote, and the ingest credential lives where a failing job prints
its environment. Reading is the share token's too, so an agent and
`variance ask concerns` see what reviewers flagged without a credential that
could flag or decide.

The trail is append-only. A concern's state is its latest step, and a reopened
concern keeps the resolution it was reopened from.

## Implementation coordinates

- `packages/tribunal/src/concerns.ts` — `createConcernStore`: the refusals, the
  trail, and the tally joined by build rather than by a subject list
- `packages/tribunal/src/concern-types.ts` — the shapes the routes and the
  client share
- `packages/tribunal/src/worker-concerns.ts` — the routes and which credential
  each requires
- `packages/tribunal/src/migration-steps-later.ts` — the tables and the
  triggers that make the trail append-only in the database
- `packages/tribunal/src/ui/concerns.tsx`, `packages/tribunal/src/ui/concern-form.tsx`
  — the card on a subject page and in the catalog, and the form

## Diagram

```mermaid
flowchart LR
  SURFACE[review-surface] -->|a suspicion, and each step on it| ROUTER[review-router]
  ROUTER --> CONCERN[concern]
  STORE[build-store] -->|the subject a concern is raised on| CONCERN
  CONCERN -->|the trail, and a build's tally| SURFACE
```
