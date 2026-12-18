# Superlinear inventory

Every superlinear performance problem we have solved, and every mark that turned
out false, kept as a scenario that runs the code before the fix at four sizes
that double. The gate records them all once, asks `variance story --growth`,
`--amplifiers` and `--repeats` of each, and fails when a detector marks a place
the inventory has not labelled, or stops marking one it did. It prints each
detector's precision and recall, and the slope of each case's visits.

A detector change is measured here: it either keeps the table, or changes the
table in the same pull request and says why. How to read a mark, the false
classes and the fixes that worked are in the skill's
[superlinear reference](../../packages/cli/skills/variance-authority/references/superlinear.md).

## The files

```
fixture/scenarios/*.test.js   one scenario per case, its tests named `n <size>`
fixture/ours/*.js             excerpts of this repository's code before each fix, each naming its commit
src/inventory.ts              each case: problem, mechanism, code before, measurement, fix, source, labels, and what each detector marks
src/record.ts                 lays the fixture out in a throwaway git project, records it, and asks the detectors
src/score.ts                  judges marks against labels; precision per mark, recall per case
src/inventory.integration.test.ts   the gate
```

jsdom 31.3.0, `@testing-library/dom` 10.4.2 and Immer 11.2.15 are pinned at the
versions before their fixes and bundled into the project with their own
dependencies left external, so a story names their functions.

## Run it

You need a checkout, `yarn install` and `yarn build`. From the repository root:

```bash
yarn vitest run --config vitest.integration.config.mts cases/superlinear-case/src/inventory.integration.test.ts
```

It takes about two minutes. Two thirds of that is `--repeats --name` on the
largest Testing Library stories, which #2746 tracks.

## Add a case

1. Write the scenario: a file under `fixture/scenarios/` whose tests run the code
   before the fix at sizes 10, 20, 40 and 80, or larger where the fixed cost hides
   the slope. Code of this repository goes in `fixture/ours/`, cut to what the
   scenario reaches, with the commit it was taken from in its header.
2. Confirm it outside the recorder: time it at doubling sizes until two steps
   agree, and write the slope in `measured`.
3. Add it to `src/inventory.ts` with a label for each place a detector marks,
   `real` or the false class it belongs to, and run the gate.
