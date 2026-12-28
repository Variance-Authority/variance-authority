# It's Friday #1: Evidence at the line

A coloured line can be surprisingly easy to misunderstand. Did a test run that code? Did the file merely load? Has the code changed since the test ran? In late September, Variance began bringing those distinctions closer to the places where people actually read code.

*Retrospective edition. Development through 2026-09-25; written later from the linked public record.*

## The line is the meeting point

[PR #7](https://github.com/Variance-Authority/variance-authority/pull/7) took information from a test record and exposed it through editor and review surfaces. Its description lists gutter marks in VS Code and WebStorm, GitHub workflow annotations and Bitbucket Code Insights. The same question could also be asked about the text in an agent's current buffer.

```text
a test run → a record of cases and regions → a line in an editor or review
```

The diagram is a reading of the workflow described by the PR. The record is the source of the evidence; the editor is where someone encounters it. Moving an answer closer to a line can change how quickly it is used, but it also makes the meaning of the mark more important. A line observed during a run, one only loaded, one no case reached and one whose source has since changed should not quietly look identical.

## A small button, a larger review question

[PR #13](https://github.com/Variance-Authority/variance-authority/pull/13) changed the outline and text colour of a secondary button in a Storybook example. The PR expected three of twelve stories to change: the button itself and two compositions that included it. That is more interesting than a count of changed screenshots. It asks whether a change in one component can be followed into the other places where it is rendered, while unrelated stories stay still.

The PR reports a 4.9:1 contrast ratio for the chosen text colour on white. That is the PR's calculation for this example, not a claim that every use of the button is accessible. A visual review still needs a person to decide whether the new images are the intended ones.

## Evidence needs a reader

[PR #10](https://github.com/Variance-Authority/variance-authority/pull/10) addressed the other side of the same exchange: a reviewer needs to know what problem a change solves and what the evidence does and does not establish. A coverage marker can point to a test; it cannot replace the question of whether that test checks the intended behaviour.

A possible direction is already visible: source lines, rendered subjects and review decisions could be connected by the runs that justify them. The hard part is keeping an observation distinct from the conclusion drawn from it, especially once the source or the rendered page has moved on.
