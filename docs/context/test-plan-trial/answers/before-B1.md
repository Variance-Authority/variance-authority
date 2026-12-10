# before-B1

| | |
|---|---|
| Test file | `integrations/tests/tests/keyboard-interactions.spec.tsx` |
| Setup commit | `2f78720d47df`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T14:56:26Z, 2026-12-10T15:02:37Z |
| Load averages, start and end | 5.76 8.29 8.17; 26.82 17.29 12.02 |
| Wall time, turns | 369 s, 14 |
| Tokens: input, cache written, cache read, output | 16, 83079, 435011, 6869 |
| Cost at list price | $0.89 |
| Skill files opened | `variance-testing` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
$V covering --file $F 2>&1 | head -120
$V grow --file $F 2>&1 | head -80
$V distill --suite e2e --file $S 2>&1 | head -60
$V ask test-claims --file $S --name "keyboard interactions: window splitter api > $n" 2>&1 | head -90
$V covering --file $F --line $l 2>&1 | cut -c1-230 | head -40
do $V covering --file lib/global/utils/$f.ts --suite e2e 2>&1 | cut -c1-230
time npx playwright test keyboard-interactions 2>&1 | tail -50
r=subprocess.run('npx playwright test keyboard-interactions --repeat-each 3 --retries 0',shell=True,cwd=W+'integrations/tests',capture_output=True,text=True)
u=subprocess.run('npx vitest run lib/flex lib/grid lib/global',shell=True,cwd=W,capture_output=True,text=True)
npx vitest run lib/flex lib/grid lib/global 2>&1 | tail -8)
```

## Answer, word for word

````markdown
The file tests keyboard control of a `Separator` in a real browser, and it does that well. **I wouldn't divide it.** The main gaps are the handler's `preventDefault` behaviour, which no test I ran checks, and an F6 test that doesn't render the layout it describes.

To check this, I broke the code 13 ways in a temporary copy, now deleted. For each break I ran this spec three times per browser project, plus the `lib/flex`, `lib/grid` and `lib/global` unit tests. Your project files are unchanged.

## What it tests
There are 8 tests, each run in a normal page and in a popup window. All 16 pass. They mostly exercise `lib/global/event-handlers/onDocumentKeyDown.ts`.

| Test | What it checks |
|---|---|
| Horizontal and vertical arrows | 5% steps, ARIA values and change counts; arrows on the other axis do nothing |
| Enter, collapsible | Collapses, then restores the previous size, including after an arrow-key resize |
| Enter, non-collapsible | Nothing happens |
| Home and End | Moves to the minimum, and to the far end with the second panel collapsed |
| F6 | Cycles forward and wraps; Shift+F6 wraps backward |
| Disabled group | Keys don't resize |
| Disabled separator | Has `aria-disabled` and no `tabindex` |

Three of the breaks were caught here but not by those unit tests:
- left/right arrows moving a vertical group
- a disabled group still resizing
- Enter acting on a non-collapsible panel

## What it misses

**Not caught by this spec or those unit tests**
- **Already-handled events:** the handler should ignore a key press that the app has already cancelled (line 12). Removing that check fails nothing.
- **Browser defaults:** removing every `preventDefault()` from the handler fails nothing, so arrows or Home/End could start scrolling the page unnoticed.

**A fault in the F6 test**
- The bare `<div />` at line 271 never reaches the page. The test serializer logs `Could not encode type` and drops it.
- The test therefore runs with two adjacent separators. Use the supported `Container` component, or remove the `<div />`.

**Missed here, but caught by unit tests**
- F6 skipping disabled separators
- Shift+F6 moving back one step without wrapping
- Enter on a panel with no remembered size
- keys pressed on a disabled separator that still has focus
- `aria-orientation`
- keyboard resizes being flagged as user interaction

These don't need browser copies.

**Other cases absent from this file** (I didn't check all of these in the unit tests)
- arrow keys at a size limit
- resizing with three or more panels
- ARIA values after Home/End
- real Tab navigation: the "not focusable" test only checks attributes, and its group is disabled too, which it doesn't need

**Loose matching**
- `getByText('"left": 5')` also matches `"left": 50`. The exact ARIA checks cover this in the Enter test, so keep them or match the layout exactly.

## Should it be divided?
No. It's 338 lines on one subject, each test sets up its own page, and they already run in parallel at about 0.3 seconds each. The long Enter test is also one coherent story: collapse, restore, resize, then restore the new size.

I'd make these changes, in order:
1. Add a test that a cancelled key press is ignored. A unit test is enough.
2. Add a browser test that handled keys don't scroll a scrollable page.
3. Fix the `<div />` in the F6 test.
4. Remove `disabled` from the `Group` in the last test, and press Tab to show the separator is skipped.
````
