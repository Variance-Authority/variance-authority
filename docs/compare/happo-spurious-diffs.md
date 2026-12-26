# Why a Happo diff appears in a story you did not change

Happo renders your stories in its own browsers and compares them with the report
from your main branch, and sometimes a story differs although nobody edited it:
a footer, for example, in a pull request that has nothing to do with footers.
One common cause is that the story shares a page with others, and one of them
left something behind. Here is how that happens, and how to find the story that
did it.

Written in December 2026 from public sources. Happo and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The modal that rendered before the footer

In Happo's Storybook integration, many stories render one after another in the
same page, so a story can meet whatever an earlier one did to that page.
Consider these two:

```ts
export const Open = () => {
  document.body.classList.add('modal-open'); // never removed
  return <Modal />;
};

export const Default = () => <Footer />;
```

If `Footer/Default` renders after `Modal/Open`, the class is still on `body`,
and any style that uses it applies to the footer. A class is only one thing that
can stay behind: the same can happen with a store, a mock, a timer, or a style
tag that a component added.

That explains a wrong picture, but not yet why it would change in a pull request
that touches neither story. The reason is that the stories are divided between
several pages, and the division changes when you add a story or change the
number of chunks. `Footer/Default` can then land on a page where no modal was
opened, and its picture changes because the class is no longer there.

Happo describes this, with the other causes, in its guide to
[spurious diffs](https://docs.happo.io/docs/spurious-diffs).

## Is it the modal, or a flaky footer?

To confirm that this is the cause, open the changed story alone in Storybook.
If it looks like the new picture, the old baseline had the leftover in it.

A flaky story is another matter, because it differs with no change in the order.
For those, Happo
[renders new examples a few extra times](https://docs.happo.io/docs/reporting-flake)
and marks the ones that disagree. Repeating the render does not have to show a
leak like the modal's, though: a leak that happens every time gives the same
picture each time the same story comes before it.

## Repair the modal, or give the footer its own page

Once you know that something leaked, you can stop it where it starts, clean up
between stories, or keep the stories apart:

| Repair | What you get |
|---|---|
| Undo the change when the component unmounts | The leak is gone, in your application too |
| Reset shared state in a decorator | Every story starts from the same state |
| Set `navigatePerStory` | A fresh page for each story. It is slower, and the leak is still in your code |

## Rendering only the changed story alone

The last repair pays for a fresh page for every story, including all those that
did not change. Variance Authority also opens Storybook once and shows the
stories one after another, so it has the same problem, but it checks for it only
when a story has changed: the run [collects that story again, alone, in a new
page](../flakiness.md#test-order-and-shared-state). If the change is gone, the
report says `order-dependent` instead of `changed`, and the picture cannot be
accepted as a baseline.

So the shared page stays fast, and only changed stories pay for a second page.
Four limits matter:

- It explains only a leak that is new. If the approved picture was clean and the
  modal starts to leak now, the footer alone matches its baseline again, and the
  report says `order-dependent`. In the case above the old baseline has the
  leftover in it, so the footer differs from it alone as well, and the report
  says `changed`.
- It does not name the story that left the state behind. It names the component
  that was affected, here the footer, and you search the run order for the
  cause.
- The number of stories it checks in one run is limited by `alone.limit`.
- If the leak was already present when you approved the picture, and is still
  there, nothing has changed and nothing is checked.

## When to stay with Happo

If `navigatePerStory` is fast enough for your suite, keep Happo and turn it on,
because one setting removes this whole class of difference.

Keep Happo also for its browsers. It runs them for you, including Safari, and
keeps their versions the same for the whole team, and its
[list of browsers](https://docs.happo.io/docs/browsers) shows what each plan
includes. Variance Authority paints with the browsers you install, and WebKit
from Playwright is not the Safari that your users have.

Whichever tool draws the picture, the diff in the footer now has a place to
look: the line in `Modal/Open` that adds `modal-open` to `body` and never
removes it.
