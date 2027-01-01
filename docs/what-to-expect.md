# What you can expect

Here is what you can expect when you add [Variance Authority](README.md) to a
project, small or large, that already has tests. It is a command-line tool with
plugins for test runners. It records which code your tests run, and compares
screenshots of your screens. Its main aim is faster CI, and its main promise is
that every job that runs has a reason to run.

Faster CI comes first. How much faster depends on your project and on the
change. Each section says what you get, then what it needs and where it stops.
The [last section](#keep-the-tests-you-have-and-run-it-yourself) has the
requirements that several parts share.

## Faster CI: every job that runs has a reason to run

CI time goes to tests, and also to setting up jobs, to builds and to other
commands. For a pull request, you can ask which of these your change needs, and
why. Your CI can then leave out the rest.

- **Tests.** Several runners leave out the tests your change does not concern
  once you [set one variable](test-an-edit.md#wrap-once-then-set-one-variable).
  When it concerns none, none runs unless its last run failed or stopped, and the
  output says so.
- **Test jobs.** After a recorded run, `variance shards` answers
  [how many jobs to start](sharding.md#choose-how-many-shards). Give it the time
  a job needs to set up, and it adds a job only when that shortens the wait by
  more than the setup costs. Give it the change and your runner's list of test
  files too, and it can
  [answer zero](sharding.md#start-only-what-the-change-needs).
- **Builds, checks and other commands.** `variance job` records
  [the files a command read](file-tracer.md), on Linux only. For a later change,
  `variance select` answers whether the command has to run.
- **The reason.** `variance select --format explain` lists the tests to run and,
  where it is known, how each one is connected to your change. When a change
  runs the whole suite or a recorded command, it names the cause.

What it needs, and where it stops:

- Faster CI is not guaranteed. A change that concerns most of your tests runs
  most of them, and recording a run takes time too.
- You write the CI step that asks and the condition that skips a job. The job
  that asks still runs on every change.
- Record a command on your main branch, and give pull requests that record.
  Without a record, or when the recorded run failed, the command runs.
- A build you needed can be skipped, for example when you add a file that the
  recorded build never read.
  [What a tracer cannot see](file-tracer.md#what-a-tracer-cannot-see) lists the
  cases.
- A job that does run still waits for a machine and installs its dependencies.
  Two jobs that compile the same code both compile it. You do not get the output
  of a build that was skipped.

## Wait less for your tests

This is how the tests to run are chosen, and how a test you needed can be
missed. Each test is judged by the best signal available: the code it ran, where
that is recorded, and the files it imports, where it is not. The tests that do
run can be split between CI jobs by how long they took, so the jobs finish
closer together. Keep a full run on your main branch as the backstop.

- It works before you record anything, by imports. A recorded run makes it more
  precise: a test that imports the file you changed, but never ran the part you
  changed, can be left out too.
  [Set up your runner](test-an-edit.md#wrap-once-then-set-one-variable) shows how.
- A record with gaps still helps. Tests it holds are chosen by what they ran, and
  the others by what they import.
- How much you save depends on the project and the change. A test that you added
  or edited runs, and so does one whose last run failed or stopped.
  [What a skipped test promises](selection-safety.md) says what else makes a
  test run.
- A test you needed can be left out. A changed file that nothing connects to a
  test runs no test, and the output
  [does not always name it](https://github.com/Variance-Authority/variance-authority/issues/2973). The full run on main shows
  the miss only if a test fails there, after the merge.
- When a test job on main fails, an action can find the merge that broke it and
  [open the pull request that reverts it](https://github.com/Variance-Authority/action#reverting-a-break).
  You decide whether to merge it.
- With some test runners the skipping is built in. With others you get a list of
  tests to skip, and your script applies it. [Splitting by time](sharding.md)
  works with fewer runners than skipping does.
  [Supported frameworks](supported-frameworks.md) compares them.

## Find your way around a codebase, whether you or your agent does the work

Ask where something is, what uses it and what a change can affect. You get the
answer in the terminal, and your coding agent can ask the same questions there
or [through MCP](agent-workflows.md). This works before you record a single test.

- You can start with an overview, in a small project or a large one, and then
  open the part you need. [`variance view`](view.md#the-map) draws a map of
  folders when there is one package, of packages when there are more, and of
  areas when there are more than 120.
- The map needs packages declared in a `package.json` or a Maven `pom.xml`.
  Without one, you can still search and ask what uses a name. When there are
  several packages, `variance ask orient` gives
  [an overview in the terminal](orientation.md#start-from-the-map) too.
- Many answers show a fixed amount, whatever the size of the project, and say
  what they left out. You narrow the question or, where the command has a limit
  you can set, raise it.
- It searches JavaScript, TypeScript, stylesheets, Python, Rust, Java, Kotlin
  and Swift in [one index](polyglot.md). In Vue and Svelte single-file components
  it reads the script and style blocks, not the template.
- A list of uses can be incomplete, for example when code is loaded by a name
  worked out while it runs. Treat it as a place to start, not as proof that
  nothing else uses the code.
- Some answers describe the code as it was when the index was last built.

## Learn more from the tests you already have

See which tests ran a line of code, which tests cover the same code, and which
code does much more work as its data grows. Use that to decide what to test,
trim or speed up.

- It needs a recorded run of your tests.
  [Supported frameworks](supported-frameworks.md) says what is recorded under
  each runner. Some record a whole class or file, not each test.
- You get candidates, and you decide. Two tests that cover the same code can
  check different things, so [read both before you delete one](own-fewer-tests.md).
- Finding [code whose work grows too fast](quadratic-complexity.md) covers
  JavaScript, TypeScript and Rust. It needs its own recording, and tests that use
  different amounts of data.
- You can read [what one test did](test-stories.md), step by step, after you run
  it again with its steps recorded. A long test
  [opens as a summary](test-stories.md#a-long-story-opens-as-a-summary), and you
  choose the part to read closely.

## See what a change did to the screen, and what caused it

Compare a screen before and after a change. In a React or Vue app, or an Angular
one [read by URL](../packages/route-collector/README.md), the review separates
the components that changed from those that only moved, such as content pushed
down the page. Your team can approve the change with a tick box on
a GitHub pull request, by committing the new images, or in a review app you host.

- [Supported frameworks](supported-frameworks.md) lists the ways to take the
  screenshots. Vitest browser mode needs Vitest 5 for this.
- Exact component names need a development build of React or Angular. Without one
  you still see [the regions that changed](attribution.md).
- Vue 3 pages name their components when you
  [capture routes](start-routes.md). A development build also names the `.vue`
  file, without a line.
- The tick box needs a workflow you add, and accepts every changed screen at
  once. To approve screen by screen, commit the new images to the branch, or host
  a review service such as [Tribunal](../packages/tribunal/README.md).
- A pull request from a fork gets no comment and no approval box.
  [Who accepts a change](placement.md#who-accepts-a-change) compares the ways to
  approve.

## Keep the tests you have, and run it yourself

Add it to a supported test runner you already use, and start with the one part
you need. Recordings and screenshots stay in storage you choose, and there is
no account to open.

- Running it and storing its files is your job. There is
  [no hosted service](compare-visual-review.md).
- It needs a recent Node and a recent version of your test runner.
  [Supported frameworks](supported-frameworks.md) links to the page for each
  runner, and [Native code](native-code.md#platforms-and-architectures) gives the
  Node version and platforms.
- Indexing code, and recording tests under most runners, need a binary. On some
  platforms, such as an Intel Mac or Alpine Linux, none comes ready and you
  [build it from our source](native-code.md#when-a-binary-does-not-arrive) with
  Rust.
- On GitLab CI and other CI systems, pull requests can still leave tests out,
  using a [recording kept in that system's cache](record-lifecycle.md#the-ci-hosts-cache).
  You write the steps yourself, and the job needs the full Git history.
- Some parts work only on GitHub Actions: the tick box, reusing what the last
  push to a pull request ran, and publishing your main branch's recording for
  laptops and agents, which is a step you add. Elsewhere each laptop records its
  own, and you post the screen report to the pull request yourself.
