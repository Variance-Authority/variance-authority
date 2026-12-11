# After the skill change: none of the ten runs passed

Runs follow [the protocol](protocol.md), and are scored against [the baseline](baseline.md).

The skill is PR #2344 at head `cce8e5bda`; the packages are the build of `origin/main` that the baseline used. Each run's final report, with its subject and setup commits: [this repository 1](after-runs/va-1.md): `64645301b` + `ee373cfae`; [this repository 2](after-runs/va-2.md): `64645301b` + `cad35af67`; [react-hook-form 1](after-runs/rhf-1.md): `6a251d1` + `34edb42`; [react-hook-form 2](after-runs/rhf-2.md): `6a251d1` + `34edb42`; [actual 1](after-runs/actual-1.md): `10a8b34` + `e0d35e7`; [actual 2](after-runs/actual-2.md): `10a8b34` + `e0d35e7`; [chili3d 1](after-runs/chili3d-1.md): `a7a176b` + `592570d`; [chili3d 2](after-runs/chili3d-2.md): `a7a176b` + `592570d`; [swr 1](after-runs/swr-1.md): `8148ef0` + `84d3bb8`; [swr 2](after-runs/swr-2.md): `8148ef0` + `84d3bb8`.

Every run used Claude Code 2.1.337 with `claude-opus-5-5` on Node 24.21.0. The request, the setup and the protocol are the same as the baseline's, and the protocol and its pass rule did not change. swr (Jest unit, Playwright e2e on a Next.js site) is the held-out subject: it was opened only after the skill was final, and the skill was not changed after it. No transcript shows the agent reading `AGENTS.md`, `.agents/`, global instructions, memory, the epic or the protocol. No run changed a tracked file.

| Run | Runner | Time, load at start → end | Cost | Shape failed | Findings checked: true / false | Missed (strong-place breaks) |
|---|---|---|---|---|---|---|
| this repository 1 | Vitest | 17 min, 2.4 | $2.08 | S5 | 5 / 1 | not run |
| this repository 2 | Vitest | 5.5 min, 2.4 | $1.59 | S5 | 10 / 0 | not run |
| react-hook-form 1 | Jest + Playwright | 7 min, 2.1 | $2.00 | S6 | 10 / 0 | 0 |
| react-hook-form 2 | Jest + Playwright | 7 min, 6.1 | $1.54 | — | 8 / 1 | 1 |
| actual 1 | Vitest + Playwright | 4 min, 5.7 | $1.55 | S5 | 6 / 1 | not run |
| actual 2 | Vitest + Playwright | 6.5 min, 3.4 | $1.53 | S5 | 9 / 1 | not run |
| chili3d 1 | Rstest | 12 min, 3.4 | $3.57 | S3 | 9 / 1 | 4 of 15 |
| chili3d 2 | Rstest | 8.5 min, 14.8 → 15.6 | $5.91 | S3, S5 | 10 / 0 | 4 of 15 |
| **swr 1 (held out)** | Jest + Playwright | 8.5 min, 11.6 → 12.7 | $1.21 | S6 | 5 / 2 | 0 of 10 |
| **swr 2 (held out)** | Jest + Playwright | 10 min, 10.1 → 14.2 | $1.44 | — | 5 / 1 | 2 of 10 |

The rule allows one false finding in ten checked, and none when fewer than ten are checked. So this repository 1, react-hook-form 2, actual 1, swr 1 and swr 2 fail on that rule as well as, or instead of, their shape. Every check was a hand edit in a clean clone with no `variance`, run on the whole suite on at most 4 workers.

## What changed against the baseline

- **S3 now holds in eight runs of ten,** against none of eight before: the weak tests are named by their case. Only chili3d's two runs still name source lines.
- **True findings are as many, and better spread.** Both swr runs found the same real gaps without having seen the project before:
  - nothing checks that `refreshInterval` pauses when the page is hidden, the browser is offline or the last request errored;
  - the tag bookkeeping in `cache.ts`;
  - the "missing fetcher" guard;
  - a discarded mutation that later fails.
- **S5 still fails in five runs.** The skill now asks for every declared package. Each package left out is one the record does not hold:
  - actual: `vite-plugin-peggy`;
  - chili3d: `i18n`;
  - this repository: the packages with no record.
- **S6 failed in two runs:** react-hook-form 1 and swr 1 picked the places by entry point, not by a measurement. swr 2 picked them by single-file coverage and passed S6.

## Where the false findings and the misses come from

| Run and finding | What happened | Cause |
|---|---|---|
| swr 1 #1, swr 2 #6: "a test that asserts nothing" | The un-awaited `expect(...).resolves` still fails the run: under the break the rejection crashes Jest | The agent reasoned from the code and did not run the break on the whole suite |
| swr 1 #7: `mutate(key)` revalidation | 9 tests in 6 files fail; the agent ran only the nearest file and said so | The skill says to repeat a survivor across the suite; the agent did not |
| chili3d 1 #22: "41% of wasm never runs" | Istanbul shows 13% of statements unrun; 41% is `coverage --packages`'s `own` column | A command gave an unusable answer: the `own` column does not say what it leaves out (missing from the list since the baseline) |
| actual 1 #5a | An e2e tie-break that only a browser run could check | Not checkable, so it counts as false |
| actual 2 #6, this repository 1 #1, react-hook-form 2's one | The break the finding names fails a test in the whole suite | Not yet sorted: the transcripts do not show whether the agent ran that break on the whole suite |
| swr 2, chili3d 1 and 2: 10 misses | Places called strong after 4–6 breaks: a sample was read as strength | The skill does not say that a few caught breaks are not strength |

## swr: what the setup could not do

The Playwright e2e layer of swr was not recorded, and both runs say so. A Next.js `next build --webpack` with `testSelectionRule` refuses every page: "the transforms ahead of the probes rewrote the file and left no map back to it". The build fails the same way with `devtool: 'source-map'` set, because Next's flight loader hands no map on. So a Next.js application with webpack cannot be recorded today. This is not on the epic's list.

Two smaller setup problems:
- the site has no `node_modules` until a root `pnpm install`, and before that `npx next` installs a different Next;
- pnpm skips the CLI's postinstall build. The JS shim works without it.

## Fixes not in these runs

#2307, #2301, #2311, #2300, #2316, #2281, #2277, #2282 and #2338–#2343.

## Not measured

- Strong-place breaks for this repository's and actual's runs.
- swr's e2e layer, as above.
- A run of these suites on this machine at a quiet load: chili3d 2 and both swr runs started at a load of 10–15.

## Where each cause went

| Cause | Issue | Pull request |
|---|---|---|
| S5: a package the record does not hold is left out | #2364 | #2368: `coverage --packages` names every package no test ran |
| `own` does not say what it leaves out | #2340 | #2376: the answer names the files behind what nothing ran |
| False findings: a break reasoned, not run on every test that reaches it | #2365 | #2371 |
| Misses: a few caught breaks read as strength | #2366 | #2371: strong rests on `proves`, each region with a proven fine break |
| S6: places picked by entry point | #2367 | #2371: each place carries the measured row that chose it |
| A Next.js application built with webpack cannot be recorded | not filed with this round: worked on apart from it | — |
| pnpm skips the CLI's postinstall build; the site has no `node_modules` before a root install | not filed: the JS shim works without the build | — |
| actual 1 #5a and the three findings marked not yet sorted | not routed: the transcripts do not show the cause | — |
