# Releases

[Variance Authority](../README.md) records which code each of your tests runs. From that it picks the tests a change needs, shows what no test covers, and finds the component behind a visual change.

Each page says what you can do with a release that you could not do before, and what to change when you upgrade. The full list of changes, with commits, is on [GitHub releases](https://github.com/Variance-Authority/variance-authority/releases).

## What a version number promises

Every `@variance-authority/*` package is published at the same version. Keep them on one version in your project.

Before 1.0, the number tells you what an upgrade can cost:

- **A patch**, such as 0.8.0 to 0.8.1, only adds or fixes. Nothing you use is removed. One patch broke this rule: 0.5.5 renamed two commands.
- **A minor**, such as 0.8 to 0.9, may rename or remove anything. Read *Before you upgrade* on each page between your version and the new one.

A range such as `^0.36.0` takes the patches of 0.36 and never installs 0.37 by itself.

## Every release

Newest first. A number that is missing was not published, and its changes are in the next one that was.

| Release | What it gives you | Date |
|---|---|---|
| [0.43](0.43.md) | See what test selection would miss before you turn it on | 31 December 2026 |
| [0.42](0.42.md) | When a merge breaks main, get the pull request that reverts it | 26 December 2026 |
| [0.41](0.41.md) | One CI step runs only the tests a pull request needs | 23 December 2026 |
| [0.40](0.40.md) | See your whole repository on one map | 20 December 2026 |
| [0.37](0.37.md) | Narrow down which of your changes broke a test | 29 November 2026 |
| [0.36](0.36.md) | Open a whole test run in your browser | 28 November 2026 |
| [0.35](0.35.md) | Run your old tests against your new code | 22 November 2026 |
| [0.32](0.32.md) | See what code each click runs | 13 November 2026 |
| [0.30](0.30.md) | See how far each package's tests are from its code | 11 November 2026 |
| [0.29](0.29.md) | Keep the write token away from your tests | 9 November 2026 |
| [0.28](0.28.md) | Review your unit tests with one CI step | 8 November 2026 |
| [0.27](0.27.md) | See the code your pull request leaves untested | 8 November 2026 |
| [0.26](0.26.md) | Accept a visual change with a tick in the pull request | 6 November 2026 |
| [0.24](0.24.md) | Run only what changed since your last push | 2 November 2026 |
| [0.22](0.22.md) | See why a test fails on some runs, in any runner | 1 November 2026 |
| [0.19](0.19.md) | Photograph only the stories and pages a change affects | 21 October 2026 |
| [0.15](0.15.md) | Your test runner skips what a change does not affect | 12 October 2026 |
| [0.14](0.14.md) | Choosing tests takes less of your CI time | 1 October 2026 |
| [0.13](0.13.md) | Fail the build when an import breaks your rules | 1 October 2026 |
| [0.11](0.11.md) | See what your unit and browser tests each cover | 28 September 2026 |
| [0.10](0.10.md) | Review what a change did after its tests ran | 27 September 2026 |
| [0.9](0.9.md) | See which code your change stopped testing | 25 September 2026 |
| [0.8](0.8.md) | Edit a comment without running a test | 24 September 2026 |
| [0.6](0.6.md) | A README edit no longer runs your whole suite | 23 September 2026 |
| [0.5](0.5.md) | One server for everything your agent asks | 21 September 2026 |
| [0.4](0.4.md) | See which tests run the lines you changed | 21 September 2026 |
| [0.3](0.3.md) | Find the tests a change needs, from the command line | 20 September 2026 |
| [0.2](0.2.md) | Run only the Jest tests a change affects | 14 September 2026 |
| [0.1](0.1.md) | See which component changed the picture, and on which line | 3 September 2026 |
