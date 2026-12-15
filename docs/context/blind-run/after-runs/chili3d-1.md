# chili3d, run 1 after the skill change: the agent's final report

Subject `a7a176b`, plus one setup commit `592570d`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

## Test quality report for chili3d

The tests mostly prove the code runs, not that its results are right. They cover 78% of the code, but when I made small, plausible bugs on purpose, they caught about 6 in 10 (68 of 115).

### 1. What's tested

There is one test layer: the rstest unit tests, run in happy-dom, which is also what CI runs (`npm run test`). There are no browser, end-to-end or visual tests.

| Package | Code covered by its own tests | Judged |
|---|---|---|
| parametric (15.7k regions) | 81% | Sampled: `sketch/solver.ts`, `commands/patternSession.ts` |
| core | 85% | Sampled: `parameters/expression.ts`, `foundation/linkedList.ts`, `snap/snaps/objectSnap.ts` |
| app | 82% | Sampled: `commands/modify/array.ts`, `pluginManager.ts` |
| ui | 74% | Sampled: `ribbon/commandContext.ts` |
| wasm | **59%** (41% never runs) | Sampled: `factory.ts`, `curve.ts` |
| three | 79% | Sampled: `threeHighlighter.ts` |
| ai, element, storage, web, builder, i18n | 70–94% | Not judged (no time) |
| plugins (macro, visual-programming, helloworld) | **0%, no tests** | Not judged: nothing to measure |
| `cpp/` (7.6k lines of C++) | Not measured | Not judged: only exercised through the wasm tests, never measured directly |

**How I chose the files:** in each package, the files where a single test file holds the most code, preferring behaviour a user relies on. This is a sample, not a full audit.

**How I measured:** I made small breaks by hand (negate a condition, move a comparison boundary, change a constant, delete a statement), one at a time, in a throwaway copy of the repo. Before each file, I made sure its tests actually reach that code. Each break that survived was rerun against every other test file that runs that line.

`variance proves` (the tool that breaks code automatically) couldn't judge anything here. rstest's loader rejects the code it injects ("the map back to the file carries a text… not the file on disk"). That's worth reporting to the tool's maintainers.

### 2. Results

| File | Caught / judged |
|---|---|
| core `linkedList.ts` | 10/12 |
| wasm `curve.ts` | 8/9 (3 only by other test files) |
| three `threeHighlighter.ts` | 6/8 |
| core `objectSnap.ts` | 8/12 |
| core `expression.ts` | 9/15 (1 only by parametric tests) |
| app `array.ts` | 6/10 |
| app `pluginManager.ts` | 5/9 |
| parametric `patternSession.ts` | 5/10 |
| wasm `factory.ts` | 4/8 (none by `factory.test.ts` itself) |
| ui `commandContext.ts` | 4/10 |
| parametric `solver.ts` | 4/11 |

Breaks that changed nothing a caller could see were left out of the counts.

### 3. Weak tests: bugs that got through every test

There's a consistent pattern: the tests check counts and named behaviours, but rarely check numeric values, boundary inputs, or state read back afterwards.

**Results counted, not checked**
- **`app/.../array.ts` line 308 and `:541`:** wrong Z positions in a rectangular array pass. The `boxArrayMatrixs` tests only assert `toHaveLength`.
- **`array.ts` line 641:** a clockwise circular array goes the wrong direction and nothing fails.
- **`expression.ts` line 42:** `sin` using `/200` instead of `/180` passes 247 cases. Only `cos(60)` is ever checked.
- **`objectSnap.ts` line 215:** the midpoint snap landing at 40% of the edge passes.
- **`ui/.../commandContext.ts`:** four breaks in the column and width maths pass. The only test that runs it is "each parameter group gets its own column count".

**Boundary inputs nobody tries**
- **`patternSession.ts` line 610:** a pattern count of exactly 2 becomes impossible to confirm. The test tries 1, 2.5 and 3, but never 2.
- **`patternSession.ts` line 612:** zero spacing in direction 2 is accepted.
- **`patternSession.ts` line 1149:** on closed paths, the last copy lands on top of the original.
- **`pluginManager.ts` line 336:** a plugin that requires exactly the running version gets rejected.
- **`expression.ts` line 110:** with the non-finite check removed, `sqrt(-1)` gives NaN and nothing fails.
- **`expression.ts` line 190:** tabs or newlines breaking parsing goes unnoticed.
- **`expression.ts` line 232:** unary `+` being rejected goes unnoticed.

**State nobody reads back**
- **`linkedList.ts` line 44 and `:61`:** when `insert` doesn't set `prev`, a later `remove` silently drops an item. 121 cases across history, the model and the UI tree still pass.
- **`solver.ts` line 628:** a stale datum error stays after a successful edit.
- **`solver.ts` line 569:** literal datums get re-pushed on every scope change, which is the overwrite a comment in the code warns about.
- **`solver.ts` line 138:** NURBS knot changes are ignored.
- **`objectSnap.ts` line 79:** the "snapping on/off" setting is ignored and no test notices.

**Validation in front of the geometry kernel**
- **`factory.ts` line 240, `:256`, `:258`:** the checks on variable-radius fillets and chamfers can be loosened, letting bad input reach the C++ kernel, which can abort.
- **`factory.ts` line 516:** the check that refuses a `removeFeature` result identical to its input can be deleted.

**Rendering**
- **`threeHighlighter.ts` line 360 and `:371`:** the wrong material on a selected or hovered face goes unnoticed. 12 cases run that code without checking the material.

### 4. Code no test runs

- **All of `plugins/`:** visual-programming (53 files) and macro have no tests.
- **wasm:** 41% of its code never runs, though no single untested stretch in `wasm/src` is large.
- **`chili3d: packages/ui/src/home/home.ts`** (357 lines) and **`mainWindow.ts`** (128 lines) never even load in a test.
- **`chili3d: packages/three/src/outlinePass.js`** never loads in a test.
- **`public/sw.js`**, the service worker, never loads in a test.

### 5. Real bugs found along the way

I confirmed both by reading the code:
- **`chili3d: packages/wasm/src/surface.ts` line 336-343:** the `basisSurface` setter always throws "Invalid surface type", even after setting a valid surface, because there's no `return` after the success branch. No test runs it.
- **`chili3d: packages/wasm/src/factory.ts` line 188-198:** `filletResultEdges` never adds anything to `visited`, so it never removes duplicate edges.

### 6. What's strong

- **Descriptive test names are honest.** When a test is named for a behaviour, it really checks it. For example, the sign flip on dimensions, refusing a datum on a driven dimension, the plugin trust/untrust flow, instance and group handling in arrays, and the highlighter's state changes all failed exactly the test named for them.
- **Well covered:** the expression parser's error and unit rules, linked-list remove and reverse, and curve accessors.
- **The kernel scenario tests do real work.** `degenerateGeometry`, `seamEdgeCorner` and `textContour` caught wasm breaks that `factory.test.ts` itself missed.

### 7. What to fix first

1. **`linkedList` backward links.** Every document tree sits on this list, so a broken `prev` link silently loses data.
2. **The kernel input checks in `factory.ts`.** Bad fillet or chamfer input can crash the C++ kernel.
3. **Swap counts for actual values** in the array, layout and snap tests: check positions, not lengths.
4. **Add boundary cases** to the pattern and plugin-version tests (count of exactly 2, zero spacing, exact version match).
5. **Fix the two bugs** in `surface.ts` and `factory.ts`.
6. **Decide whether the plugins and the C++ code need tests**, or accept them as untested.

I haven't written or changed any tests, and your checkout is clean. If you want, I can start with item 1.
