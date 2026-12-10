# before-B2

| | |
|---|---|
| Test file | `integrations/tests/tests/keyboard-interactions.spec.tsx` |
| Setup commit | `2f78720d47df`, Variance Authority `64645301bb03` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node v26.13.1 |
| Started, ended | 2026-12-10T15:16:51Z, 2026-12-10T15:22:29Z |
| Load averages, start and end | 10.34 13.50 13.60; 23.38 21.04 17.15 |
| Wall time, turns | 336 s, 13 |
| Tokens: input, cache written, cache read, output | 14, 74296, 346745, 6150 |
| Cost at list price | $0.79 |
| Skill files opened | `variance-testing` |
| `git status` afterwards | clean |

## `variance` and test commands, in order

Lines as the agent wrote them; one inside a loop or a script ran many times.

```text
npx variance covering --file lib/global/event-handlers/onDocumentKeyDown.ts 2>&1 | head -150
npx variance ask test-claims --file integrations/tests/tests/keyboard-interactions.spec.tsx --name "$n" 2>&1 | head -60
npx variance covering --file lib/global/$f.ts --suite $s --format json 2>/dev/null | jq -c '.ranges[]? | {s:(.startLine//.start//.lines), e:(.endLine//.end), k:.kind, n:.name, state, c:((.cases//.tests//[])|length)}' | head -50
npx variance covering --file lib/global/event-handlers/onDocumentKeyDown.ts --line 139 2>&1 | head -30
r=subprocess.run(['npx','playwright','test','tests/keyboard-interactions.spec.tsx','--repeat-each=3'],cwd=root+'/integrations/tests',capture_output=True,text=True,timeout=250)
npx vitest run > $D/o 2>&1
```

## Answer, word for word

````markdown
**This is a sound spec with one subject, the keyboard behaviour of `Separator`, so I wouldn't divide it.** The main gap is that nothing checks how the key handler cooperates with the browser and the host app's own key handlers.

I ran it in a temporary copy, now deleted. All 8 tests passed three times in both Playwright projects (page and popup). I then broke the library in nine ways to see what the tests notice. Your project files are unchanged.

## What it tests

| Test | What it checks |
|---|---|
| Horizontal and vertical arrow keys | 5% steps both ways, ARIA values and change counts; arrows on the other axis do nothing. The vertical test also checks that `data-separator` changes to `focus`. |
| Enter, collapsible panel | Collapses, then restores the previous size, including after the user resizes |
| Enter, non-collapsible panel | Does nothing |
| Home and End | Home goes to the left panel's minimum; End collapses the right panel |
| F6 | Cycles forward and wraps in both directions |
| Disabled group | Arrows, Enter and Home do nothing |
| Disabled separator | Has `aria-disabled` and no `tabIndex` |

Breaking the cross-axis check, the collapsible check, the disabled-group check, End or the disabled `tabIndex` made the matching test fail every time. This spec is also the only one that runs the disabled-group check in the key handler (`onDocumentKeyDown.ts:19`). No unit test reaches it.

## What it misses

**Not caught by this spec or the unit suite (worth adding):**
1. **`preventDefault()` on handled keys.** I removed all eight calls and everything still passed. In a real app, arrows, Home and End could then scroll the page while resizing. Test this in a scrollable page and assert that the scroll position doesn't change.
2. **Keys the app has already handled** (`onDocumentKeyDown.ts:12`). Removing this check also went unnoticed, and no recorded test enters it. A unit test is enough: cancel the keydown in a capture listener and assert that the layout doesn't change.

**Missed here, but caught by unit tests (no need to duplicate):**
- Keys pressed on a separator that becomes disabled while focused
- `aria-orientation`

**Covered by unit tests, but not run in a browser here:**
- Snap sizes
- F6 skipping disabled separators
- Enter restoring a pixel-sized panel after the group is resized

**Smaller gaps in this file:**
- **Limits:** no arrow press is made at a minimum or maximum size.
- **Home:** it never collapses the left panel, because only the right one is collapsible.
- **Disabled group:** End and F6 aren't pressed.
- **Disabled separator:** the test also disables the group, and never tries to focus the separator. Drop `disabled` from the `Group`, then press Tab and check that focus skips it.
- **Loose text match:** `getByText('"left": 5')` also matches `"left": 50`. The neighbouring `"right": 95` and ARIA checks cover for it today.

## Should it be divided?

**No, neither the file nor its tests.** It's 338 lines, and every test uses the same setup style and goes through the same component.

The longest test, Enter on a collapsible panel, should also stay whole. Its sequence of collapse, restore, resize, collapse, restore is what proves the *latest* size is remembered.

If the file grows, group it with `describe` blocks for resizing, collapsing, focus and disabled. Put the new scroll test here and the already-handled-key test in `Separator.test.tsx`.
````
