# Compare with the tool you already have

Compare [Variance Authority](README.md) with the part of your current
setup you want to change. Each page below describes how to try that
capability alongside the tools you already run.

| You already run | For example | What is different here | Compared in |
|---|---|---|---|
| Visual review | Playwright's `toHaveScreenshot`, Percy, Chromatic, Argos, Applitools | You control rendering and storage. A capture with [attribution](attribution.md) can tie a changed region to a component and source file. | [Choose a visual review operating model](compare-visual-review.md) |
| Test selection | `jest --changedSince`, `vitest --changed`, `nx affected`, Datadog Test Impact Analysis, Teamscale, pytest-testmon | When the saved execution evidence supports it, selection can narrow a file's importers to tests that ran the affected code. | [Coverage-based test selection](coverage-test-selection.md#the-idea-is-old) |
| Coverage reporting | Codecov, Coveralls, Istanbul, c8 | Each suite's coverage is counted by kind over one total, with the code only one kind runs, and a change in the number is broken down into the regions that changed it. | [Compare coverage services](compare-coverage.md) |

An [execution record](execution-record.md) can support selection and
coverage reporting. A visual capture alone does not record which source
regions ran. To connect the two, [record a journey](journeys.md). See
[which observations you can reuse](evidence-field.md) before adding an
integration.
