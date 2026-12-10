# before-M1

| | |
|---|---|
| Test file | `packages/query-core/src/__tests__/utils.test.tsx` |
| Setup commit | `92db814dc824`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T14:53:21Z, 2026-12-10T14:56:03Z |
| Load averages, start and end | 12.05 10.03 8.60; 5.55 8.42 8.21 |
| Wall time, turns | 161 s, 18 |
| Tokens: input, cache written, cache read, output | 18, 97784, 563361, 12952 |
| Cost at list price | $1.15 |
| Skill files opened | `variance-testing` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
$V covering --file packages/query-core/src/utils.ts 2>&1 | head -150
$V covering --file packages/query-core/src/utils.ts 2>&1 | cut -c1-220 | head -120
$V distill --file packages/query-core/src/__tests__/utils.test.tsx 2>&1 | cut -c1-250 | head -80
$V proves --file src/__tests__/utils.test.tsx --source src/utils.ts -- npx vitest run src/__tests__/utils.test.tsx --typecheck.enabled=false > /tmp/proves_q.txt 2>&1
$V proves --file packages/query-core/src/__tests__/utils.test.tsx --source packages/query-core/src/utils.ts -- sh -c 'cd packages/query-core
exec node_modules/.bin/vitest run src/__tests__/utils.test.tsx --typecheck.enabled=false' > /tmp/proves_q.txt 2>&1
$V covering --file packages/query-core/src/utils.ts --format json > /tmp/cov_q.json
$V grow --file packages/query-core/src/utils.ts 2>&1 | cut -c1-250 | tail -60
$V proves --file packages/query-core/src/__tests__/utils.test.tsx --source packages/query-core/src/utils.ts -- sh -c 'cd packages/query-core
exec ../../node_modules/.bin/vitest run src/__tests__/utils.test.tsx --typecheck.enabled=false' > /tmp/proves_q.txt 2>&1
r=subprocess.run(['../../node_modules/.bin/vitest','run','--config','vitest.config.mjs',*args],capture_output=True,text=True)
```

## Answer, word for word

````markdown
`utils.test.tsx` is a good unit test of the pure helpers in `utils.ts`, but it has seven gaps that no other `query-core` test covers. Make one small split: move `matchMutation` out, and leave the rest together.

I broke `utils.ts` on purpose in a temporary copy and ran both this file and all 673 `query-core` runtime tests against each break. The copy is deleted, and `git status` is clean. I didn't run the framework adapters' tests.

## What it tests
It has 88 passing cases over 14 functions:

- **Well covered:** `replaceEqualDeep` (what is reused, what is copied, `undefined` handling), `shallowEqualObjects`, `partialMatchKey`, `isPlainObject`, `isValidTimeout`, `hashKey` and the `addToArray` limits.
- **Partly covered:** `ensureQueryFn`, `addConsumeAwareSignal`, `shouldThrowError` and `isPlainArray`.
- **Barely covered:** `matchMutation` has one case, which expects `false`. The file still passes if the function always returns `false`.

## What it misses
**Nothing in `query-core` catches these breaks.** I tried an assertion for each: all pass on today's code and fail on the break.

| Gap | Break that goes unnoticed | Assertion to add |
|---|---|---|
| `matchMutation` with `exact` | `exact` is ignored | key `['a','b']` matches filter `['a']`, but not with `exact: true` |
| `ensureQueryFn` priority | `initialPromise` wins over a real `queryFn` | given both, it returns `queryFn` |
| `replaceEqualDeep` depth limit | the limit drops from 500 to 5 | still copies at depth 500, returns `next` as is at 501 |
| `addConsumeAwareSignal` internal signal | `internalSignal` is dropped | `context[fetchSignal]` is the signal passed in |
| `replaceData` in production (`utils.ts:566`) | structural sharing is off in production | with `NODE_ENV` set to `production`, equal data returns the previous reference |
| `addToArray` returns a new array | the input array is changed | the input is the same afterwards |
| `isPlainArray` with holes | sparse arrays are accepted | `isPlainArray(new Array(2))` is `false` |

I'd add the first five first. The depth test at line 488 only checks the leaf at depth 502, so it never shows that sharing works up to the limit.

**Other test files cover these:**
- `matchQuery`, `replaceData` outside production, `timeUntilStale`, `functionalUpdate`, `resolveQueryValue` and `sleep` have no direct cases here, but other files run them.
- Other files also catch breaks in `matchMutation`'s `status` and `predicate`, and in the signal staying unread until used. That last one is the main point of `addConsumeAwareSignal`, so it deserves a direct case here too.

**Cleanup:**
- The prepend cases at lines 569 and 598 are the same test, so delete one. The append cases at 535 and 560 differ only in omitting `max` or passing `undefined`.
- "Modified prototype" (line 128) uses `Object.create(Graph)`, so its `addVertex` setup does nothing. `new Graph()` was probably intended.
- Removing the constructor checks at `utils.ts:492-505` fails no test, because the prototype check at line 508 rejects the same ordinary objects. That looks like redundant code rather than a test gap.

## How to divide it
Split by dependency, not length:

1. **New `utils.filters.test.tsx`:** move `matchMutation` here, and add its `exact`, `status` and `predicate` cases plus direct `matchQuery` cases. These need a real client, queries and mutations.
2. **`utils.test.tsx`:** keep everything else, and drop the runtime imports of `QueryClient` and `Mutation`.

Only that one case of the 88 uses the client. Its imports make the file load 14 modules (about 4,700 lines) that no case enters. The file already runs in about 0.6 seconds, so the gain is isolation: a break in the client could no longer stop the pure helper tests from loading.

I wouldn't split further. The other groups are short, independent and follow the repo's usual one test file per source file.
````
