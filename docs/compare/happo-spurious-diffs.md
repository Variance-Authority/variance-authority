# Why a Happo diff appears in a story you did not change

Happo renders your stories in its own browsers and compares them with the report
from your main branch. Sometimes a story differs although nobody edited it.
This page explains one common cause, stories that share a page, and how to find
the story that left something behind.

Written in December 2026 from public sources. Happo and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The story that ran before

In Happo's Storybook integration, many stories render one after another in the
same page. Consider two of them:

```ts
export const Open = () => {
  document.body.classList.add('modal-open'); // never removed
  return <Modal />;
};

export const Default = () => <Footer />;
```

If `Footer/Default` renders after `Modal/Open`, the class is still on `body`,
and any style that uses it applies to the footer. The same can happen with a
store, a mock, a timer, or a style tag that a component added.

The stories are divided between several pages. Add a story, or change the number
of chunks, and the division changes. `Footer/Default` can then land on a page
where no modal was opened. Its picture changes, in a pull request that has
nothing to do with footers.

Happo describes this, with the other causes, in its guide to
[spurious diffs](https://docs.happo.io/docs/spurious-diffs).

## Repair the leak, or give each story a page

| Repair | What you get |
|---|---|
| Undo the change when the component unmounts | The leak is gone, in your application too |
| Reset shared state in a decorator | Every story starts from the same state |
| Set `navigatePerStory` | A fresh page for each story. It is slower, and the leak is still in your code |

First confirm that this is the cause. Open the changed story alone in Storybook.
If it looks like the new picture, the old baseline had the leftover in it.

A flaky story is another matter: it differs with no change in the order. For
those, Happo
[renders new examples a few extra times](https://docs.happo.io/docs/reporting-flake)
and marks the ones that disagree. A leak that happens every time gives the same
picture each time the same story comes before it, so repeating the render does
not have to show it.

## Rendering the changed story alone

Variance Authority also opens Storybook once and shows the
stories one after another, so it has the same problem. It checks for it when a
story has changed: the run [collects that story again, alone, in a new
page](../flakiness.md#test-order-and-shared-state). If the change is gone, the
report says `order-dependent` instead of `changed`, and the picture cannot be
accepted as a baseline.

So the shared page stays fast, and only changed stories pay for a second page.
Three limits matter:

- It does not name the story that left the state behind. It names the component
  that was affected, and you search the run order for the cause.
- The number of stories it checks in one run is limited by `alone.limit`.
- If the leak was already present when you approved the picture, and is still
  there, nothing has changed and nothing is checked.

## Reasons to keep Happo

Happo runs the browsers, including Safari, and keeps their versions the same for
the whole team. Its [list of browsers](https://docs.happo.io/docs/browsers)
shows what each plan includes. Variance Authority paints with the browsers you
install, and WebKit from Playwright is not the Safari that your users have.

Keep Happo also if `navigatePerStory` is fast enough for your suite. It removes
this whole class of difference with one setting.
