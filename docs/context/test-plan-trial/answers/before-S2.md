# before-S2

| | |
|---|---|
| Test file | `packages/query-core/src/__tests__/retryer.test.tsx` |
| Setup commit | `92db814dc824`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T15:05:48Z, 2026-12-10T15:09:54Z |
| Load averages, start and end | 16.65 19.88 14.42; 9.14 14.77 13.56 |
| Wall time, turns | 245 s, 17 |
| Tokens: input, cache written, cache read, output | 18, 80187, 462692, 10101 |
| Cost at list price | $0.94 |
| Skill files opened | `variance-testing` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
$V covering --file packages/query-core/src/retryer.ts 2>&1 | head -150
$V grow --file packages/query-core/src/retryer.ts --function createRetryer 2>&1 | head -150
variance covering --file src/retryer.ts 2>&1 | cut -c1-260 | head -90
variance grow --file src/retryer.ts --function createRetryer 2>&1 | cut -c1-300| head -120
variance distill --file src/__tests__/retryer.test.tsx 2>&1 | cut -c1-300 | head -50
variance proves --file src/__tests__/retryer.test.tsx --source src/retryer.ts -- vitest run src/__tests__/retryer.test.tsx --coverage.enabled=false --typecheck.enabled=false > /tmp/claude-501/retryer-proves.txt 2>&1
variance covering --file $F 2>&1 | cut -c1-220 | head -70
variance grow --file $F --function createRetryer 2>&1 | cut -c1-260| head -90
variance distill --file $T 2>&1 | cut -c1-260 | head -40
variance proves --file $T --source $F -- vitest run src/__tests__/retryer.test.tsx --typecheck.enabled=false > /tmp/claude-501/retryer-proves.txt 2>&1
../../node_modules/.bin/vitest run src/__tests__/gap.test.tsx 2>&1 | tail -40)
```

## Answer, word for word

````markdown
**Keep `retryer.test.tsx` as one file.** It covers the main retry, cancel and pause paths well, but misses several retry options and the whole "start while blocked" path. All 15 cases pass.

To find the gaps, I broke `retryer.ts` one behaviour at a time in a scratch copy. I ran this file and then all 673 `query-core` runtime tests against each break.

## What it tests
- **Outcomes:** it resolves with `fn`'s result, or rejects once a numeric `retry` runs out. A synchronous throw is retried.
- **Backoff:** the exact default delays, 1s doubling to a 30s cap. In the full run, this was the only test that caught a changed cap.
- **Cancel:** `CancelledError` carries `revert` and `silent`, and cancelling after success does nothing. A retry cancelled during its delay neither pauses nor runs again.
- **`cancelRetry` / `continueRetry`:** only when called during the retry delay.
- **Network:** going offline pauses a retry, and it can resume. `always` and `offlineFirst` can both start offline.
- **`initialPromise`:** only one that rejects, after which `fn` takes over.

## What it misses

**No `query-core` test caught these:**

| Gap | Break that still passed |
|---|---|
| Default of 3 retries | Changed to 4 |
| `retry` as a function | Function ignored, or given the wrong count |
| `retryDelay` as a function | Given the wrong count |
| `cancelRetry()` while an attempt is running | Ignored until after another delay |
| `always` retrying while offline | Paused instead |
| Second `cancel()` | `onCancel` fired twice |
| `isCancelledError` (deprecated, still exported) | Always returned `false` |
| `canRun` turning false before a retry | Check removed |

- I drafted tests for all but the `canRun` gap, and they pass on the current code. These are missing tests, not bugs.
- The React, Preact and Solid `useQuery` tests do use function forms of `retry` and `retryDelay`, but their callbacks ignore the failure count.

**Only tests in other files caught these** (mostly `query` and `mutation`):
- **Blocked start:** `start()` when offline or when `canRun` is false. Every case here passes `canRun: () => true`.
- **Early `continue()`:** calling it while still offline or unfocused must not resume.
- **Focus:** an unfocused window pausing a live retry. The "unfocused" case here only covers a cancelled one.
- **Numeric `retryDelay`:** it's set to 100 here, but replacing it with the default delay goes unnoticed.
- **`onFail` on the last failure:** it should not fire. The test at line 68 checks calls 1 and 2 but not the total, so add `toHaveBeenCalledTimes(2)`.
- **Other defaults:** no retries on the server, and an undefined `networkMode` meaning `online`.

## Should it be divided?
No: it's 337 lines about one module, with one shared setup, and its tests take about 35 ms. Group it with `describe` blocks instead:
- **`createRetryer`**
  - `retry and delay`
  - `cancel`
  - `cancelRetry / continueRetry`
  - `pause and continue` (including blocked start)
  - `networkMode`
  - `initialPromise`
- **`canFetch`** and **`isCancelledError`** as separate top-level blocks

The one case to split is line 298, which checks both `canFetch` and `canStart`. Add a `canRun: () => false` check to the `canStart` half.

I'd start with the function forms of `retry` and `retryDelay`, the default retry count, `cancelRetry` during an attempt, and blocked start.

No tracked files changed. My runs did refresh some ignored Vitest cache files under `node_modules`. I removed the other caches they created, along with the scratch copy and draft tests.
````
