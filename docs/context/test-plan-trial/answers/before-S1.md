# before-S1

| | |
|---|---|
| Test file | `packages/query-core/src/__tests__/retryer.test.tsx` |
| Setup commit | `92db814dc824`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T14:46:47Z, 2026-12-10T14:52:25Z |
| Load averages, start and end | 3.69 5.24 7.09; 16.68 10.24 8.57 |
| Wall time, turns | 337 s, 16 |
| Tokens: input, cache written, cache read, output | 18, 78300, 465187, 7847 |
| Cost at list price | $0.88 |
| Skill files opened | `variance-testing` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
$V covering --file src/retryer.ts 2>&1 | cut -c1-220 | head -130
$V proves --file src/__tests__/retryer.test.tsx --source src/retryer.ts -- npx vitest run src/__tests__/retryer.test.tsx --typecheck.enabled=false 2>&1 | head -300
$V grow --file src/retryer.ts 2>&1 | cut -c1-300 | head -120
$V distill --file src/__tests__/retryer.test.tsx 2>&1 | head -60
$V covering --file $S 2>&1 | cut -c1-200 | head -110
$V proves --file $T --source $S -- sh -c 'cd packages/query-core
npx vitest run src/__tests__/retryer.test.tsx --typecheck.enabled=false' 2>&1 | head -300
$V grow --file packages/query-core/src/retryer.ts 2>&1 | cut -c1-260 | head -90
$V distill --file $T 2>&1 | cut -c1-300| head -50
node_modules/.bin/variance proves --file packages/query-core/src/__tests__/retryer.test.tsx --source packages/query-core/src/retryer.ts -- sh -c 'cd packages/query-core
npx vitest run src/__tests__/retryer.test.tsx --typecheck.enabled=false >/dev/null 2>&1' >$O/out 2>$O/err
node_modules/.bin/variance grow --file packages/query-core/src/retryer.ts --function createRetryer --suite query-core 2>&1 | grep -n -A60 -i "^values" | cut -c1-300
try: r=subprocess.run(['node_modules/.bin/vitest','run','--testTimeout=2000']+f,capture_output=True,text=True,timeout=100)
```

## Answer, word for word

````markdown
`retryer.test.tsx` is a direct unit test of `createRetryer`. It covers the main retry flow well but misses several retry options and most of the pause and resume rules. **Don't split the file; group its cases with `describe` blocks instead.**

To find the gaps, I made 29 deliberate breaks to `retryer.ts`, one at a time, in a temporary copy. I ran each against this file and then the whole query-core suite. Unmodified, all 15 cases and all 673 suite tests pass.

## What it tests
| Area | Covered |
|---|---|
| Settling | Success; rejection once retries run out; recovery from a synchronous throw |
| Delay | Default backoff: 1, 2, 4, 8, 16, then 30 seconds |
| Cancelling | `CancelledError` with its options; `onCancel`; no effect after success; a cancelled retry never pauses (offline or unfocused) |
| Retry control | `cancelRetry` during the delay; `continueRetry` undoing it |
| Network | Pausing and resuming a retry; starting offline with `always` and `offlineFirst`; `canFetch` and `canStart` |
| `initialPromise` | A rejected one is followed by a call to `fn` |

## What it misses

**Nothing in query-core catches these.** The whole suite passed with each one broken:
1. **`retry` as a function:** it can be ignored entirely, or given the wrong count or error. The React, Preact and Solid `useQuery` tests do use one, but I didn't run those.
2. **`retryDelay` as a function:** the same applies to its arguments. Both functions should get a count starting at 0, while `onFail` starts at 1.
3. **The default of 3 retries:** changing it to 4 goes unnoticed.
4. **`cancelRetry()` while an attempt is still running:** it should reject as soon as that attempt fails, with no delay and no `onFail`. The current test only calls it during the delay.
5. **Retrying offline with `networkMode: 'always'`:** the current test succeeds first time, so it never reaches a retry.
6. **`canRun` turning false before a retry:** every case here uses `() => true`.
7. **`isCancelledError`:** no query-core test runs it. It's deprecated but still exported.

**Only other query-core files catch these**, mostly `query.test.tsx` and `mutation.test.tsx`:
- **Starting while blocked:** no case here calls `start()` when it has to wait, so that whole branch never runs.
- **Resuming too early:** `continue()` should do nothing while still offline or unfocused.
- **Pausing on lost focus:** the unfocused case here only checks that a cancelled retry *doesn't* pause.
- **Cancelling while paused:** it should reject without calling `onContinue`.
- **Other options:** a numeric `retryDelay`, `retry: false`, no retries on the server, and an undefined `networkMode`.

**Two existing tests are weaker than their names:**
- **`initialPromise` (line 322):** its assertions still pass if `initialPromise` is ignored. The run fails only because of an unhandled rejection. Add a case where `initialPromise` succeeds and `fn` is never called.
- **Retry limit (line 68):** it doesn't check how many times `onFail` ran, so an extra call on the final failure passes. Add `toHaveBeenCalledTimes(2)`.

## Should it be divided?
At 337 lines it covers one module with one shared setup, and the 15 cases take about 15 ms. Most of a run is jsdom startup, which each extra file would repeat. I'd group it like this:

- `running and retrying`: success, limits, sync throw, `retry` forms, `onFail`, `initialPromise`
- `retryDelay`: default backoff, number, function
- `cancel`: options, after settling, during the delay, while paused
- `cancelRetry / continueRetry`: during an attempt, during the delay, undone
- `pausing and resuming`: blocked start, offline, unfocused, `canRun`, early `continue()`
- `networkMode`: a table of mode × first attempt or retry

`canFetch` and `isCancelledError` should get their own top-level `describe` blocks, since they aren't part of `createRetryer`. That means splitting the combined `canFetch`/`canStart` test at line 298.

I'd add tests for gaps 1–5 first, along with the two fixes. Gap 6 matters less, because queries always pass `() => true`.

The project's tracked files are unchanged, and I've deleted the temporary copy. The Variance tool did refresh its source index in the git-ignored `node_modules/.cache`.
````
