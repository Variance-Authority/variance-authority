# How Wallaby chooses which tests to run as you type

Wallaby runs JavaScript tests while you edit and shows the results and coverage
beside your code. Change one line in a function that three tests call, and it
can run only those three, even if their test file holds forty. This page
explains how Wallaby finds them, why an equally small edit sometimes starts many
more, which settings change that, and what to use when the question comes from
CI instead of your editor.

Written in December 2026 from public sources. Wallaby and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Three tests out of forty

Wallaby starts after the edit itself, or after a delay you configure, and with
`runMode: 'onsave'` it waits until you save the file. Then it looks up which
tests depend on the changed line. It can pick three from a file of forty because
it works [below the level of a test file](https://wallabyjs.com/docs/), and
often what it picks is a single test.

When the three finish, their results, their errors and their coverage marks
change in the editor, while every other test keeps the result of its last run on
screen. Wallaby also keeps the results of the last session, which is why the
next start is quick: with Smart Start it begins with only the tests of the files
you open or edit.

## When the same line starts many more

Now suppose that most of your code imports the file you are editing. Loading a
file can run code, so Wallaby treats every module a test imports as a dependency
of that test, even if the test uses nothing from it. Your file is then a
dependency of most tests, and the edit can start many more than the three that
call the function.

These [settings](https://wallabyjs.com/docs/config/overview/) change the result:

| Setting | Effect |
|---|---|
| `ignoreFileLoadingDependencyTracking: true` | Only tests that use what the changed file exports run |
| `runAllTestsInAffectedTestFile: true` | The whole test file runs when one of its tests is affected |
| `runAllTestsWhenNoAffectedTests: false` | An edit linked to no test runs nothing. This is already the case with Jest, Vitest and webpack |

With the first one, loading the file is no longer enough to start a test, but it
has a risk to understand before you set it. If a module does something important
as it loads, such as registering a handler, a change to that part no longer runs
the tests that depend on it.

## The same line in a pull request

So far the answer was for one editor session, and for the person or the agent
working in it. Once the line is pushed, the question is different: which tests
do the commits of the whole branch need, on a machine that has never run them?

Variance Authority is built for this second question. A run on your main branch
records [the functions and branches each test file ran](../execution-record.md),
and that record is [shared with every CI job](../sharing.md). Git gives the
changed lines, and [the test files that ran none of them are left
out](../selecting.md).

It also handles loading differently. A change inside a function, like ours,
selects the tests that ran the function, however many others import the file. A
change to code that runs while the module loads, such as registering that
handler, selects every test that loaded it.

You can also run it locally, and under Jest and Vitest it can [skip single
cases](../test-an-edit.md#skip-the-cases-your-edit-did-not-reach) inside a test
file. But it is a command you start after an edit, and it has no editor marks,
no debugger and no watch mode.

## Using Wallaby in the editor and a record in CI

If your CI run is slow too, you can use Wallaby and Variance Authority together.
They do not share data and do not need to: Wallaby reads your runner's
configuration in the editor, while in CI you wrap [the Jest](../jest.md) or
[Vitest](../vitest.md) configuration, record one full run, and set a variable on
the next. The CI side costs the time to record and needs the full Git history in
the checkout. It also has [cases no record
shows](../selection-safety.md#what-no-record-shows), so the main branch keeps
running everything.

If your CI run is already fast, Wallaby alone is the right choice. And if the
problem is waiting for feedback while you write, a faster pull request does not
solve it, and Wallaby does.
