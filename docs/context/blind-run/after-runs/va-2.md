# this repository, run 2 after the skill change: the agent's final report

Subject `64645301b`, plus one setup commit `cad35af67`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

## Test quality report for variance-authority

**Bottom line:** the unit tests run almost all of the code (87%), but in the places I sampled they often don't check what that code works out. In two of the five files, ordinary one-line bugs went unnoticed by every existing test. Two of those are serious: one would let a cache skip work it should redo, and one weakens the sign-in check against forged callbacks.

I fetched the shared mainline records for unit, integration and chromium. They were recorded at `64645301`, one commit before HEAD, and that commit only changed agent docs. I ran mutation checks with `variance proves` on five files and confirmed the key findings by hand in a throwaway worktree, now removed. I changed no tracked files and wrote no tests in the repo, and the main checkout's record is unchanged.

### 1. What each layer runs

| Layer | Regions run (49,727 total) | Notes |
|---|---|---|
| unit | 43,379 (87.2%) | 28,582 regions are run by unit tests and nothing else |
| integration | 10,202 (20.5%) | Mostly `sense` (46%) and `cli` (21%); 0% of its own code in most other packages |
| chromium (e2e) | 8,684 (17.5%) | Strongest in `playwright` (80%), `presentation`, `observe` and `route-collector` |
| site, site-job | not recorded | Not judged: there is no shared record for them |
| `jvm/`, Rust native code in `sense` | — | Not judged: not JavaScript |

- **Nothing ran:** 4,304 regions.
- **No suite recorded these files at all:** 70 files, mostly in `sense/src/test-selection` (8 files), `storybook/src` (6), `help/src` and `route-collector/src`.
- **Weakest packages overall:** `storybook` 56.9%, `editors` 71.4%, `vitest-browser` 71.2% and `route-collector` 72.2%. `playwright` reaches only 31.5% in unit tests but 88.5% once the browser layer is counted.

### 2. How I chose what to sample

In each package I picked the files with the most code that only one test file runs, plus the authentication code because a defect there costs the most. I sampled five files. That's a sample, not a full audit.

### 3. Weak tests (the existing tests still pass with these bugs planted)

**`packages/core/src/relate/merkle.ts`** (the `condense` dependency-graph walk). Tested by `merkle.test.ts`; no integration or e2e test runs these lines.
- **Line 279:** I changed `parent !== undefined` to `parent === undefined`, which stops a node passing information up to its parent. All 12 merkle tests still pass. A loop of three files (a→b→c→a) then gets split and the files get different digests. The only cycle the tests use is two files.
- **Line 276:** I deleted `frameEdge.pop()`. Now when a file imports two others, it stops following after the first import. In my probe, a change in the second import no longer changed the importing file's digest, so a cache would wrongly skip it as unchanged. The tests only use chains and a single fan-in, never a fan-out.
- `proves` also reported 26 other breaks in this file that no test caught.
- One CLI test (`ask-symbol-line.test.ts`) also reaches these lines, but it loads the built output in `packages/core/dist`, so it can't count as covering them.

**`packages/tribunal/src/github-signin.ts`.** Tested by `github-signin.test.ts`; no other layer runs it. The test's fake GitHub ignores the request it receives, and all 18 tests passed under each of these four changes:
- **Line 83:** changing the first `||` to `&&` makes the callback accept an empty `state=` from a browser with no state cookie. No test sends a callback without a cookie. This is the forged-callback gap.
- **Lines 103–122:** I deleted `client_secret` and `code` from the request to GitHub's token endpoint, and nothing noticed (0 of 12 tests caught removed fields there). The `authorization` header sent to the GitHub API can also be removed without any test failing.
- **Line 175:** no test signs in without a `return` parameter.
- **Line 138:** no test has GitHub answer 403; only 404 is tested.
- Also never run: an error from the token endpoint (line 112), `/user` errors (lines 129 and 131), and non-GET requests (line 147).

**`packages/core/src/compare/value.ts`**
- **Lines 88–92:** the sort that orders the results can be removed and no test notices, even though the code comments say this ordering reaches a report.
- **Lines 160–161:** the array-length edge cases (`>=` changed to `>`) survive.

**`packages/core/src/attribute/closure.ts`:** 46 breaks no test caught. They are in the ordering functions (`sharedClosures`, `codeUnitOrder`), in `subsumed`, and in `under` at line 264, which handles the empty path.

**Not judged:** `sense/src/story/compare.ts`. The tool's sanity check came back silent, which means some of its tests pass even when the code throws, so none of its results can be trusted. It also left 90 changes untried.

### 4. Gaps in the record itself

- One recorded unit case stopped partway through the run: `ask-symbol-line.test.ts > … says the recording does not open…`. Because it stopped, the record has unknown spots in several core files, for example `compare/value.ts` line 78-91 and `story/compare.ts` line 150-156.
- site and site-job have no record, so they are not judged.

### 5. What's strong

The main paths in `compare/value.ts` (`walk`, `kindOf`, the delta recording) are well checked. Most changes there were caught by specific assertions, at lines 37, 43, 105 and 153 of `value.test.ts`. The sign-in tests reliably catch the happy path, the redirect-escape cases and expired or forged sessions. That only covers the changes tried; it doesn't make these files sound overall.

### 6. What to do first

1. **`github-signin`:** have the fake `fetch` check what it is sent (method, body, auth header), and add cases for a callback with no cookie and empty state, a 403 from the repository, a sign-in with no return path, and the token and `/user` error branches.
2. **`merkle`:** add a three-file cycle and a file with two imports. Both failed under the planted bugs in my probes and pass on today's code.
3. Fix or rerun the stopped `ask-symbol-line` case so the unknown spots in the record are filled in.
4. Assert the output order in `compare/value.ts` and `closure.ts`.
5. Find out why `story/compare.ts`'s tests pass when its code throws.

The full `proves` output for each file is in `scratchpad/proves/*.txt`. I haven't written or changed any tests in the repo; tell me if you want me to add these.
