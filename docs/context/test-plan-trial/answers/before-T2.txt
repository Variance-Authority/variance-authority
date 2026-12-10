# before-T2

| | |
|---|---|
| Test file | `src/middleware/cors/index.test.ts` |
| Setup commit | `ffa14cd9e573`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T15:02:48Z, 2026-12-10T15:05:03Z |
| Load averages, start and end | 26.87 17.61 12.19; 24.21 21.54 14.68 |
| Wall time, turns | 133 s, 14 |
| Tokens: input, cache written, cache read, output | 18, 63791, 464609, 6711 |
| Cost at list price | $0.74 |
| Skill files opened | `variance-testing`, `variance-testing/references/proves.md` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
npx --no-install variance proves --file src/middleware/cors/index.test.ts --source src/middleware/cors/index.ts -- npx vitest run --project main --coverage.enabled=false src/middleware/cors/index.test.ts 2>&1 | cut -c1-900 | head -230
npx --no-install variance grow --file src/middleware/cors/index.ts --function cors 2>&1 | cut -c1-500 | head -150
npx --no-install variance distill --file src/middleware/cors/index.test.ts 2>&1 | cut -c1-300| head -40
npx --no-install variance proves --file src/middleware/cors/index.test.ts --source src/middleware/cors/index.ts -- npx vitest run --project main --coverage.enabled=false --silent src/middleware/cors/index.test.ts >$O/out 2>$O/err
npx --no-install variance proves --file src/middleware/cors/index.test.ts --source src/middleware/cors/index.ts -- npx vitest run --project main --coverage.enabled=false src/middleware/cors/index.test.ts >$O/out 2>$O/err
r=subprocess.run(['node_modules/.bin/vitest','run'],capture_output=True,text=True,timeout=150,env={**__import__('os').environ,'NO_COLOR':'1'})
NO_COLOR=1 node_modules/.bin/vitest run probe 2>&1 | grep -v '^ *at \|^$' | head -60
NO_COLOR=1 node_modules/.bin/vitest run probe 2>&1 | grep -v '^ *at \|^$' | head -60
NO_COLOR=1 node_modules/.bin/vitest run probe --reporter=verbose 2>&1 | grep -v '^ *at \|^$' | head -40
```

## Answer, word for word

````markdown
The file tests the `cors()` middleware end to end: real requests go through a real `Hono` app, and the tests check the response headers. Its biggest gap is that nothing checks that an **array** allowlist rejects an origin that isn't on it. Keep it as one file, but group the tests into `describe` blocks and split a few of them.

All 25 tests pass. I also broke the middleware on purpose in a throwaway copy to see which regressions they catch. The project's files are unchanged.

## What it tests
- **Origin:** default `*`, a single string, an array, and sync or async functions.
- **Preflight:** the 204 status, default, fixed and function-supplied methods, and allowed headers (configured or echoed from the request). It also covers max-age and a very long header value, and that test does catch a return to the slow regex split.
- **`Vary`:** set, appended to or left alone, depending on the origin setting.
- **Credentials with `*`:** the request's origin is never reflected. This is the best-guarded area: six tests fail if you break it.

## What it misses
Each of these changes to the middleware still passes all 25 tests:

| Priority | Regression that goes unnoticed | Why |
|---|---|---|
| **High** | An array allowlist accepts any origin | "Allow multiple origins" (line 216) never sends a disallowed `Origin`; its "unmatched" requests send none, or only a `Referer` |
| **High** | A function returning `null` (deny) is treated as `*` | No origin function in the tests ever denies |
| **High** | `Expose-Headers` is sent only on preflight | It is checked only on `OPTIONS`, but browsers use it on the actual response |
| **High** | With a specific origin, `Allow-Credentials` is missing from the actual response | That setup is tested only on preflight |
| Medium | `Vary: Origin` is dropped for rejected origins or function origins, which risks wrong cached responses | `Vary` is checked only for allowed string or array origins |
| Low | `maxAge: 0` is ignored | Only 600 is tested |
| Low | The context `c` isn't passed to the origin or methods functions | No callback uses it |
| Low | Preflight keeps `Content-Length` and `Content-Type` | Nothing sets them first |
| Low | The fallback for a missing `allowMethods` changes (line 96) | No test runs it |

Some existing tests are also weaker than they look:
- **Duplicate headers (line 359):** it checks only `Allow-Origin`. Using `cors()` twice actually gives `Vary: Origin, Origin`. That is harmless, but the test name suggests otherwise.
- **Missing routes:** `/api6` and `/api8` have no `GET` handler, so those tests check headers on 404 responses.
- **`evil-example.com` (lines 321 and 343):** it is sent as a `Referer`, which the middleware never reads. Send it as `Origin`.

I also found that `cors({ origin: undefined })` returns a 500 on every request, because the explicit `undefined` overrides the default. Decide what it should do before writing a test for it.

## How to divide it
Separate files aren't worth it: this is one small module, and the tests take about 35 ms. Inside the file:

1. **Group by behaviour:** `origin matching`, `preflight`, `actual response headers`, `Vary`, and `credentials with wildcard origin`.
2. **Build the app in each test:** a small helper such as `appWith(options)` would replace the shared `/api` to `/api10` routes, whose settings sit hundreds of lines from their tests.
3. **Split the multi-request tests:** give "Allow multiple origins" separate allowed, disallowed and no-`Origin` cases. Use `it.each` for the matching sync and async tests.
4. **Merge the wildcard credentials tests:** the seven from lines 424–513 mostly repeat each other. Use one table for actual requests and one for preflight, covering both explicit `*` and the default. Assert `toBe('*')`, because the current `not.toBe(origin)` also passes when the header is missing.

Start with the four high-priority tests, since they matter more than the reorganisation.
````
