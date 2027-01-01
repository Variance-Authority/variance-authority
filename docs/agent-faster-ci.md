# Have an agent make CI faster

A coding agent can measure where your CI spends its time, name the cause of each
delay, and stop with a short report of projects, each one a change that would
shorten the wait. You choose which it does. Where one would skip tests, every
test still runs until a trial shows what skipping would miss.

Start the agent in your repository with this prompt. On GitHub Actions it needs the
[GitHub CLI](https://cli.github.com/) signed in, and nothing of ours installed:

```text
Read https://raw.githubusercontent.com/Variance-Authority/variance-authority/main/packages/cli/skills/variance-authority/references/faster-ci.md
and follow it in this repository. Change nothing until I have chosen from your
report.
```

## What you get

1. **The wait today**: the median and the slowest tenth of your recent pull
   request runs, and what causes most of it. The commands are for GitHub Actions;
   on another CI the agent takes the same numbers from its API or its pages.
2. **The projects**, largest gain first. Each names the delay it removes, the
   time it should gain, the work, and which failures CI could then miss.
3. **What to leave alone**, and what the agent could not measure.

Some projects change only the CI configuration. Others use Variance
Authority, and the report says which.

## What happens after you choose

The agent opens one pull request for each project and leaves the merge to you.
It measures again the same way, and proposes to undo a change that did not
shorten the wait. Where tests would be skipped, it first runs
[a trial](selection-safety.md#try-it-before-it-skips-anything) in which every
test still runs.

## With Variance Authority installed

The same [instructions](../packages/cli/skills/variance-authority/references/faster-ci.md)
ship with [Variance Authority](README.md), which records the code each test runs
and how long it took. If your project has it, with
[its skill linked](agent-cli.md#point-an-agent-at-it), this is enough:

```text
Use the variance-authority skill to make this repository's CI faster. Change
nothing until I have chosen from your report.
```

[Make CI faster](path-faster-ci.md) explains the steps if you would rather do
them yourself.
