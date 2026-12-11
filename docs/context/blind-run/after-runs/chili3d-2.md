# chili3d, run 2 after the skill change: the agent's final report

Subject `a7a176b`, plus one setup commit `592570d`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

I measured the test quality by deliberately planting small bugs in the code and checking whether the tests catch them. Across all 12 packages, the tests caught **60 of 88 planted bugs (68%)**. Line coverage is 80%, so it overstates how much the tests actually check. The tests are good at their main paths but often miss boundary values, second branches, and effects they never assert on.

### What is tested at all

| Area | Region coverage | Judged? |
|---|---|---|
| Unit tests (rstest + happy-dom), the only recorded layer, recorded at HEAD | 80.0% | yes, sampled |
| Browser scenarios (`npm run test:scenarios`) | — | no: not wired into the coverage record, and they need a dev server and Chrome |
| C++ kernel (`cpp/src`) | — | no: there is no test suite |
| Plugins (`macro`, `visual-programming`, `helloworld-*`) | 0% from their own tests | there are no tests to judge |

Coverage from each package's own tests: storage 93%, element 94%, ai 86%, core 85%, builder 83%, app 82%, parametric 81%, three 79%, ui 74%, web 70%, **wasm 59%** (much of the rest of wasm only runs through parametric's tests).

### Did the tests catch the planted bugs?

The usual tool for this (`variance proves`) doesn't work in this repo: a build step rewrites source files without a source map, so every broken build fails before any test runs. Instead I planted one small bug at a time in throwaway copies of the repo: a flipped condition, a moved boundary, a dropped call, a removed property. I only counted places a test actually reaches, and left out bugs that change nothing a caller can see.

| Package | Caught | Weakest spot |
|---|---|---|
| storage, element | 6/6 | — |
| wasm | 5/6 | `chamferTwoDist` only refuses "too small" when both distances are too small |
| parametric | 16/20 | sketch-transform maths with a rotated frame; pattern count of exactly 2 |
| app | 9/14 | negative circular-array angle; which end `extend` trims; exact plugin version match |
| core | 8/14 | the expression guard against non-finite results; `parseParameterValue("")`; linked-list back links |
| three | 6/9 | rectangle and vertex picking only see easy inputs |
| ui | 4/7 | ribbon tab visibility is never evaluated |
| ai | 6/12 | `chatPanel.ts`: 111 cases run every line, but 4 of 6 planted bugs survived |

### Weak tests

Four patterns account for almost every survivor:

1. **Boundaries are skipped.** Tests check values clearly inside and outside a limit, but not the edge itself: pattern count of exactly 2 (`patternSession.ts` line 835, `:1051`), plugin version `>=0.6.0` against `0.6.0` (`pluginManager.ts` line 336), 1000 shown as "1k" (`chatPanel.ts` line 434), exactly 40 ref tokens (`capabilityEngine.ts` line 170).
2. **Inputs zero out the term that matters.** Drags only along one axis, identity transforms, angle 0, every shape's centre inside the selection rectangle. Sign errors survive at `sketchTransform.ts` line 563 and `:668`, `array.ts` line 641, `threeView.ts` line 113 and `:1024`.
3. **The tests check the kind of result, not the value.** The midpoint snap asserts its type but not where it lands (`objectSnap.ts` line 215). Only one `<>` placeholder in a text override is ever tested (`annotation.ts` line 567). The context-meter warning class is never asserted (`chatPanel.ts` line 747).
4. **Side effects nothing asserts.** Deleted nodes stay selected (`delete.ts` line 54). Ancestors don't expand on select (`tree.ts` line 169). Any keystroke commits the half-typed value (`input.ts` line 108). Disposal on ref handover (`capabilityEngine.ts` line 126).

### Code no test runs

- **Plugins:** `visual-programming/src/editor.ts` and all the math nodes, and the `macro` manager, editor and storage.
- **UI:** `ui/src/home/home.ts`, `mainWindow.ts` and `viewport/layoutViewport.ts`, plus the ribbon's tab and view styling (`ribbon.ts` lines 54, 66, 175, 209, 227).
- **Most unrun ranges in files that do load:** `wasm/src/factory.ts`, `shape.ts` and `surface.ts`, `three/src/threeView.ts` and `threeVisualContext.ts`.

### What is strong

- Storage transactions and the DOM bookkeeping in `Collection`: every planted bug was caught.
- Parametric's committed feature data, visibility, and undo/cancel restores.
- The solver's degrees-of-freedom accounting.
- `threeHighlighter` (4 of 4 caught) and the plugin trust checks.

These are often caught by a test named for exactly that behaviour.

### A real bug found along the way

In `chili3d: packages/wasm/src/factory.ts` line 190-193, `filletResultEdges` checks a `visited` set that nothing ever adds to. So the duplicate-handle removal its doc comment promises never happens.

### What to fix first

1. In `evaluateExpression`, test that `sqrt(-1)` and `1e999` are rejected; right now they could pass NaN or Infinity into geometry.
2. In `chamferTwoDist`, test one too-small distance, which currently reaches a kernel that can't catch exceptions.
3. Fix `filletResultEdges`.
4. Add boundary-value and rotated or diagonal input cases to the sketch-transform, pattern and array tests.
5. Make the chatPanel tests assert what the user sees, not just run the code.

This is a sample, about 3 to 6 bugs per package placed where a user would notice, so a high score for a file means those bugs were caught, not that the file is sound. I didn't edit any tests or source in your checkout, and I deleted the throwaway copies afterwards.
