# before-T1

| | |
|---|---|
| Test file | `src/middleware/cors/index.test.ts` |
| Setup commit | `ffa14cd9e573`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T14:43:46Z, 2026-12-10T14:45:48Z |
| Load averages, start and end | 4.51 5.26 7.47; 5.46 5.81 7.41 |
| Wall time, turns | 120 s, 15 |
| Tokens: input, cache written, cache read, output | 18, 66772, 442777, 6954 |
| Cost at list price | $0.76 |
| Skill files opened | `variance-testing`, `variance-testing/references/proves.md` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
npx --no-install variance covering --file src/middleware/cors/index.ts 2>&1 | head -60
npx --no-install vitest run --project main --coverage.enabled=false src/middleware/cors/index.test.ts --reporter=verbose 2>&1 | tail -50
npx --no-install variance proves --file src/middleware/cors/index.test.ts --source src/middleware/cors/index.ts -- npx vitest run --project main --coverage.enabled=false src/middleware/cors/index.test.ts 2>&1 | cut -c1-420 | head -170
npx --no-install variance distill --suite main --file src/middleware/cors/index.test.ts 2>&1 | head -50
npx --no-install variance grow --file src/middleware/cors/index.ts --function cors 2>&1 | cut -c1-400| head -110
npx --no-install variance proves --file src/middleware/cors/index.test.ts --source src/middleware/cors/index.ts -- npx vitest run --project main --coverage.enabled=false --silent --reporter=dot src/middleware/cors/index.test.ts >../proves.txt 2>../err.txt
npx --no-install variance distill --file src/middleware/cors/index.test.ts 2>&1 | head -30
npx vitest run --project main --coverage.enabled=false src/middleware/cors/probe.test.ts 2>&1 | grep -v '^$'
const r=spawnSync('npx',['vitest','run','--project','main','--coverage.enabled=false','--silent','--reporter=json','src/middleware/cors/index.test.ts'],{encoding:'utf8'})
```

## Answer, word for word

````markdown
**Keep it as one file.** It tests one small middleware and all 25 tests pass, in about 0.2 s. It does need grouping into `describe` blocks and several missing assertions. The most serious gap is that an origin list could allow every origin and no test would fail.

I made 20 small breaks to `cors/index.ts` in a temporary copy, and 15 went unnoticed. The copy is deleted and your project files are unchanged.

## What it tests
All tests send requests through a real `Hono` app and read the response headers.
- **Origin:** default `*`, a single string, a list, and sync and async functions.
- **Preflight:** 204 status, default and configured methods, and methods from a function. It also covers echoed request headers, max age and exposed headers.
- **`Vary`:** set, appended to or left alone, depending on the origin setting.
- **Wildcard with credentials:** never reflects the caller's origin (7 tests).
- **Regressions:** the 200,000-space header test does catch a slow regex split.

## What it misses
**Security and caching**
1. **Disallowed origin against a list:** "Allow multiple origins" claims to check this, but those requests send no `Origin`, only a `Referer` at most. Allowing any non-empty origin passes.
2. **Lookalike origins:** prefix matching passes, so `http://example.com.evil.test` would be allowed.
3. **Credentials off:** always sending `Access-Control-Allow-Credentials: true` passes. No test checks that it is absent.
4. **`Vary: Origin` on refused origins or function origins:** removing it passes, which risks wrong cached responses. Nothing checks that a wildcard preflight omits it either.

**Options and edge cases**

5. `exposeHeaders` is only checked on preflight, though it matters on the actual response.
6. `maxAge: 0` could be dropped unnoticed.
7. Nothing checks that the context argument reaches the `origin` and `allowMethods` functions.
8. Removing the `Content-Length` and `Content-Type` cleanup on preflight passes.
9. `allowMethods: undefined` is the only branch no test runs.
10. From reading the tests, none has configured `allowHeaders` differ from the requested headers, or has an origin function return `null`.

**Two behaviours to decide on**
- **Duplicate `Vary`:** applying `cors()` twice returns `Vary: Origin, Origin`. "Should not return duplicate header values" only checks `Access-Control-Allow-Origin`.
- **`cors({ origin: undefined })`:** this returns a 500 on every request, because the explicit `undefined` overrides the `*` default. The type signature suggests it is allowed.

## How to divide it
Use `describe` blocks within the file:

| Group | Contents |
|---|---|
| Origin matching | string, list, function; allowed, refused and missing origin for each |
| Preflight | methods, headers, max age, 204 |
| `Vary` | actual and preflight responses |
| Credentials | on, off, with wildcard |
| Composition | raw `Response`, middleware applied twice |

- **Build each app next to its tests.** `/api` to `/api10` are set up far from where they are used. `/api6` and `/api8` have no route, so those tests check 404 responses without saying so.
- **Split "Allow multiple origins"** into allowed, refused and no-origin cases.
- **Use `it.each` for the sync and async pairs.**
- **Merge the overlapping wildcard tests** into a table of origins for actual requests and one preflight test. Keep both `origin: '*'` and the default origin. Assert `toBe('*')`, because the current `.not.toBe(origin)` checks also pass when the header is missing.

I'd add tests for gaps 1–4 first, then regroup.
````
