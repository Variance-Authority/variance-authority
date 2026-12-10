# before-M2

| | |
|---|---|
| Test file | `packages/query-core/src/__tests__/utils.test.tsx` |
| Setup commit | `92db814dc824`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T15:10:58Z, 2026-12-10T15:16:13Z |
| Load averages, start and end | 11.24 14.31 13.47; 8.88 13.74 13.69 |
| Wall time, turns | 313 s, 19 |
| Tokens: input, cache written, cache read, output | 24, 79243, 802262, 12573 |
| Cost at list price | $1.05 |
| Skill files opened | `variance-testing` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
$V covering --file src/utils.ts 2>&1 | cut -c1-240 | head -90
$V distill --file src/__tests__/utils.test.tsx 2>&1 | head -60
time $V proves --file src/__tests__/utils.test.tsx --source src/utils.ts -- npx vitest run src/__tests__/utils.test.tsx --typecheck.enabled=false > $T/proves.txt 2>&1
$V covering --file $U > $T/cov.txt 2>&1
$V distill --file $F 2>&1 | cut -c1-300 | head -60
$V proves --file $F --source $U -- sh -c 'cd packages/query-core
exec npx vitest run src/__tests__/utils.test.tsx --typecheck.enabled=false' > $T/proves.txt 2>&1
$V covering --file $U --format json > $T/cov.json 2>$T/cov.err
$V grow --help 2>&1 | head -40
$V grow --file packages/query-core/src/utils.ts --function $f 2>&1 | grep -A25 -i '^ *values' | cut -c1-300 | head -28
```

## Answer, word for word

````markdown
`utils.test.tsx` is a solid unit test of the pure helpers in `utils.ts`, but it has several real gaps. I wouldn't divide it by helper; I'd only move its one `matchMutation` test out.

I broke `utils.ts` in memory, one change at a time, and ran query-core's 673 runtime tests against each change. No project files changed; only ignored tool caches under `node_modules` did.

## What it tests
It has 88 tests covering 14 helpers:
- **Strongest:** `replaceEqualDeep` (structural sharing), `partialMatchKey`, `shallowEqualObjects` and `hashKey`. When I removed `hashKey`'s key sorting, only this file failed.
- **Also covered:** `isPlainObject`, `isPlainArray`, `addToArray`, `isValidTimeout`, `ensureQueryFn`, `shouldThrowError`, `addConsumeAwareSignal`, `hashQueryKeyByOptions` and `keepPreviousData`.
- **Barely covered:** `matchMutation` has one test, for a mutation with no key.

## What it misses
No query-core test noticed these breaks. For each one, I checked that a small test passes today and fails on the break. Most important first:

| Gap | Break that went unnoticed | Test to add |
|---|---|---|
| `matchMutation` with `exact` (`utils.ts:278`) | `exact: true` treated as a prefix match | key `['a','b']`, filter `['a']` with `exact: true` → `false` |
| `ensureQueryFn` with both sources (`:661`) | `initialPromise` wins over a real `queryFn` | pass both, expect `queryFn` back |
| `addToArray` returns a new array (`:607`) | append changes the caller's array | check the input is unchanged |
| `replaceEqualDeep` depth limit (`:398`) | limit cut from 500 to 10 | equal data is shared with 500 wrappers, not with 501 |
| `addConsumeAwareSignal` internal signal (`:733`) | `fetchSignal` never passed on | `object[fetchSignal]` is the signal, and `getSignal` hasn't been called |
| `addConsumeAwareSignal` getter (`:737`) | `getSignal` called on every read | read twice, expect one call |
| `isPlainArray` (`:470`) | arrays with holes accepted | `new Array(2)` → `false` |
| `isPlainObject` (`:492`) | guard removed; no test enters this branch | `Object.create({ constructor: null })` → `false` |

The existing depth test only checks that sharing has stopped by level 502, so a much lower limit still passes.

**Not worth adding here:** this file never calls `matchQuery`, `replaceData`, `timeUntilStale`, `functionalUpdate`, `resolveQueryValue` or `sleep`, but other query-core tests run them all. The breaks I tried in `matchQuery`'s filters, `timeUntilStale` and `structuralSharing: false` were all caught there.

**Misleading tests:**
- **"modified prototype" (line 128):** it uses `Object.create(Graph)`, so the `Graph.prototype` it sets up is never involved. `new Graph()` would match the name.
- **"should copy objects which are not arrays or objects" (line 360):** it actually checks that the `Map` is kept by reference, not copied.

## Should it be divided?
Only by moving that one test:
1. **Move the `matchMutation` block (lines 512–525) to `mutationCache.test.tsx`.** Its `find` and `findAll` filter tests are already there, and the `exact` test belongs with them.
2. **Remove the `QueryClient` and `Mutation` imports from this file.** That one test is the only reason it loads the whole package entry point, including 14 modules (about 4,700 lines) that no test here uses.
3. **Keep the rest together.** The other 87 tests are small, mirror one source file and need almost no setup. If `utils.ts` is ever split, split the tests the same way; `replaceEqualDeep` is the natural first piece, at about 280 lines.

I'd start with the `matchMutation` move and its `exact` test, then the `ensureQueryFn` and `addToArray` tests.
````
