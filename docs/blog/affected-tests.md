# Two edits in one file: 33 test files or 1,057

"Run only the affected tests" can mean several things. [Nx](https://nx.dev) and [Turborepo](https://turborepo.dev) say which projects an edit affects. [Variance Authority](../README.md), our tool, says which test files ran the edited code in an earlier run. (A third meaning, the test files that import the edited file, has [its own post](vitest-changed.md).) We made four small edits to one file in our own repository and asked all three. Each of the other two gave one answer for all four edits: 57 of 67 projects from Nx, and all 67 from Turborepo. Ours ranged from no unit test files to 1,057 of 1,384. For the repository's browser tests it was no help at all: every edit selected all 90 files.

## The target: the file at the bottom of our own monorepo

Selection matters only where the tests take long enough to wait for. Our repository has 67 packages and 1,751 test files. The 1,384 unit test files hold about 21 minutes of test time, if you add it up over all the workers.

`hash.ts`, in the `core` package, is the hard case. It turns text into short, stable names, and nearly every other package depends on it. Two of its functions matter here:

- `digestString` hashes a string. Most of the product calls it somewhere.
- `fileNameFor` turns an id into a safe file name. A few stores call it.

We made four edits to that file, one at a time: one `if` in `fileNameFor`, one `if` in `digestString`, a comment inside `fileNameFor`, and a new exported type.

## Which projects?

Nx and Turborepo work from the project graph. An edited file belongs to a project, and the edit affects that project and every project that depends on it.

| Edit | Nx | Turborepo |
| --- | --- | --- |
| `fileNameFor` | 57 of 67 | 67 of 67 |
| `digestString` | 57 of 67 | 67 of 67 |
| A comment | 57 of 67 | 67 of 67 |
| A new type | 57 of 67 | 67 of 67 |

The 57 projects hold more than 1,700 of the 1,751 test files.

The ten projects between 57 and 67 come from our root `package.json`. It lists six of our own packages as dependencies, `core` among them, and Turborepo counts whatever the root depends on as an input to everything. When we removed those six lines, it answered 57 too. If `--affected` selects everything in your repository, look there first.

The project graph is not always this wide. For an edit to one of our example apps, both tools selected one project.

## Which test files?

Variance Authority keeps an [execution record](../execution-record.md): which functions, branches and callbacks each test file ran. An edit selects the test files that ran the edited part.

| Edit | Unit, of 1,384 | Integration, of 162 | Browser, of 90 |
| --- | --- | --- | --- |
| `fileNameFor` | 33 | 28 | 90 |
| `digestString` | 1,057 | 130 | 90 |
| A comment | 0 | 28 | 90 |
| A new type | 0 | 28 | 90 |

These are counts of files selected. We did not run them, and did not check here whether a selection misses a failing test. One more unit test file, whose record is incomplete, is selected on every run, and the table leaves it out.

**The unit column is what the record is for.** The first two edits are in the same file and the same package, about 70 lines apart. The 33 files take about 24 seconds of test time, and the 1,057 about 19 minutes. A record can't make `digestString` cheap, because most of the suite really does run it.

**The integration column has a floor of 28.** Those tests start one of our command line programs as a separate process, and the record can't see inside it. So each of those tests [names the program it starts](../selecting.md), in a comment we write by hand, and is selected when the program or anything it imports changes. The program imports `hash.ts`, so any edit to the file selects the test, and that includes a comment. Without our comment, the test could be left out when it should run.

**The browser column is the whole suite every time.** Before the first browser test, we load a script into the page, and `hash.ts` is bundled into it. Our configuration says that a change to anything in that script reruns everything. One shared script makes a fine-grained record useless for those 90 files.

If you are considering a tool like ours, count those two groups in your own suite first: tests that start another process, and code that loads before any test.

## The type needs both answers

The new type selected no unit tests, and that is right: a type does not exist when the tests run. But a type can stop other packages from compiling, and the record has nothing to say about that. Type checking needs the project graph.

A project is a wide unit, and it answers for every kind of work: lint, types, builds and tests. A region of code is a narrow unit, and it answers only for tests that run the code. So the two fit together: let the task runner choose what to lint, check and build, and let the record choose the unit tests.

## A cache answers a different question

Nx and Turborepo also store the output of a task under a hash of its inputs. We tried Turborepo's cache on `build`. The first build of 40 tasks took 90 seconds. The second, with nothing changed, took 0.2 seconds.

Then we added the comment to `hash.ts` and built again. None of the 40 tasks came from the cache, because every package we build depends on `core`, directly or through the root's list. The new type did the same.

A cache helps when these exact inputs have been built before, by you or by a colleague. Selection helps when they have not.

## What Nx and Turborepo do better

- **They need no history.** The graph comes from the checkout. Our record comes from an earlier run, which somebody has to make, store and replace as the code changes. Without one, you run everything.
- **They cover the whole pipeline**, where we only choose tests.
- **They skip work completely** when the cache has the result. We would set that up first.
- **They have no blind spot at a process boundary.** A test that starts your program is in a project like any other, as long as that project declares the dependency.

We would add a record when people often edit packages that everything depends on, and wait minutes for the unit tests. Keep a full run somewhere, whichever you use. [Selection safety](../selection-safety.md) lists what can make our answer wrong, and [a longer measurement](../selection-tanstack-query.md) follows sixty commits of another repository.

## How this was run

Run on 16 December 2026, on an M4 Max with 14 cores and 64 GB.

- [Our repository](https://github.com/Variance-Authority/variance-authority) at `63d957bb4`. Nx 24.1.1, Turborepo 2.11.15, and Variance Authority 0.39.0 built from source.
- We don't use Nx or Turborepo ourselves. We gave each a minimal configuration in a copy of the repository: an empty `targetDefaults` for Nx, and one `build` task for Turborepo. Both were asked to compare a branch with `main`.
- Turborepo refused to build at first, because `core` and another package depend on each other. We removed one development dependency before the cache test. The build times are from single runs.
- Nx's [Ultracache](https://nx.dev/docs/features/ci-features/remote-cache#ultracache-and-affected) narrows the selection by the files a task read. It runs in Nx's cloud, and we did not try it.
- The test columns count what each edit added to what is selected with no edit.
- The columns cover the 1,636 test files in the three suites we record. Test times come from the record.
