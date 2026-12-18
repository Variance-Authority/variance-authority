---
"@variance-authority/sense": minor
"@variance-authority/cli": patch
"@variance-authority/mcp": patch
---

`variance story` answers a case of any length. A route of 200,000 steps used to stop with `RangeError: Maximum call stack size exceeded`. Now the native addon reads the route, folds it, draws it, picks the level that fits, and writes the text or JSON. The same addon writes what `ran` prints for a told execution and what `variance grow --values` reads from a story. JavaScript only gets back the finished answer, never the route. Every answer is byte for byte what it was before. `@variance-authority/sense/story` no longer exports the route reader or its pieces: `readRoute`, `drawRoute`, `drawToldRoute`, `foldSteps`, `numbered`, `drawings`, `pick`, the text helpers, `toldSpan`, `pageChanges` and `readRepeats`. Use `answerStory`, `toldExecution` and `readHanded` instead. A new subpath, `@variance-authority/sense/package-home`, exports `packageOf` and `packageName`. They find a file's package from the nearest manifest, and the story answer and the CLI now share them.
