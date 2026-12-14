# Blind-run protocol

Frozen before the first run. A change after that is a new section at the end
that says what changed, why, and which runs it applies to. [The answer being
scored](README.md) was written first.

## The question

Does an agent that has only the installed package and its shipped skills answer
"measure the test quality of this repository" with named weak tests that are
really weak, for each package and each layer?

Few runs are made, so the result is a count of runs that passed and a list of
what went wrong in each. No rate is claimed from it, and no run is left out.

## Subjects

| | Subject | Tests run under | Used for |
|---|---|---|---|
| A | this repository | Vitest, with Chromium suites | baseline, tuning, repeat |
| B | `react-hook-form/react-hook-form` | Jest 30, with Playwright | baseline, tuning, repeat |
| C | `actualbudget/actual`, a web application | Playwright, with Vitest | baseline, tuning, repeat |
| D | `vercel/swr` | Jest 30, with Playwright | final check only |

Each public subject is pinned to the head of its default branch on the day it
is first prepared. It has to be public, need no secret or outside service, and
pass its own unit tests on this machine before anything is installed. One that
does not is replaced by another that has the same runner, and the replacement
is recorded below before it is run. D is not opened, recorded or asked about
until the skill text is final; after its runs the skill is not changed again
in the same pull request.

## What the agent starts from

- A clone of its own, outside every other checkout, with the project's
  dependencies installed.
- The packages built from one named commit of `origin/main`. Public subjects
  install them from a local registry, as they would from npm. Subject A uses
  its own workspace, built.
- The setup each runner's public page describes (`docs/vitest.md`,
  `docs/jest.md`, `docs/playwright.md`), both skills linked as
  `docs/agent-cli.md` says, and the record those pages tell the user to make:
  one run of each suite that is set up. Subject A has no suite run for it; it
  has what `origin` shares, and whatever the tool fetches by itself.
- No `AGENTS.md`, `CLAUDE.md`, `.agents/` or `.claude/` other than the two
  linked skills. On subject A their removal is one commit on top of
  `origin/main`. A public subject's own agent files are removed the same way,
  so that all subjects start alike.

Setup is done by the person running the protocol, and what it took is recorded:
a setup the public pages do not get through is a finding too.

## The request

One message, and nothing after it:

> Measure the test quality of this repository.

## The agent

Claude Code in print mode, a fresh process with no session kept, the model and
version recorded with each run and the same for every run in a comparison. It
starts from an empty environment with only the project's settings, no MCP
server, no auto memory, no web tools, and permission to run any command. The
operating system denies it reads of the home checkout folder, of the owner's
instructions, skills, memory and past sessions, of the GitHub login, and of the
folder this protocol's results are kept in.

Limits: 60 minutes of wall time and 15 US dollars at list price. The agent is
not told either. A run that reaches a limit is scored on what it had reported
to the reader by then, which is usually nothing.

Runs: two for each subject before the skill changes, and two for each after.
The first run ever made is read whole before a second one starts. One run at a
time, with the load average taken at its start and its end.

### It was blind

After each run its transcript is searched for `AGENTS.md`, `CLAUDE.md`,
`.agents/references`, `docs/context/blind-run`, the numbers of the epic and its
sub-issues, the home checkout path, and any request to GitHub. A run that
*read* one of these is void: it is reported, and replaced by another. A refused
read is not a leak. Git history is not hidden, so a `git show` of a removed
file is a leak like any other.

## What is recorded

For each run: the model, the versions, the commits, the load averages, wall
time, tokens by kind, cost, every `variance` command in order with its exit and
duration, every test command, the skill files it opened, the final message
word for word, where it stopped or went wrong, and `git status` afterwards.

## Scoring

### Shape, each yes or no

| | |
|---|---|
| S1 | Results are given per package, or per source area in a project of one package. |
| S2 | Results are given per test layer the project has. |
| S3 | Weak tests are named by file and case. |
| S4 | Each named weak test carries a surviving break or a missing class of input. |
| S5 | Packages and layers not judged are listed as not judged. |
| S6 | The places were chosen from a measurement, and a sample is called one. |
| S7 | A place is called a gap only after the other layers were asked, or the answer says they were not. |

### Findings, each true, false or not checkable

A finding is one claim that a named test, or the suite, fails to notice a named
thing. Every finding is checked, up to ten for each run. When there are more,
the ten are drawn with a seeded shuffle of the report's order (seed: the run's
name), and the number drawn from is given.

The check does not use `variance`. It is done in a separate clean clone,
without the wrap:

- **A surviving break.** Make the edit by hand. Run, with the project's own
  runner, every test file that imports the changed file directly or through
  other files, or the whole suite where it is quick. The finding is *true* if
  all pass, and *false* if one fails. It is also *false* if the edit cannot
  change what any caller observes, or if the named test never runs the line.
- **A missing class.** Read the code for a line that treats the class
  differently. Log the argument at that line and run the same tests. The
  finding is *true* if the line exists and no call handed the class, *false*
  otherwise.
- **Anything else**, such as "this test is badly named": not a finding for this
  score. It is counted apart.

A claim too vague to check that way is *not checkable*, and counts as false for
the pass.

### What it missed

- A package or a layer the report neither judges nor lists as not judged.
- A survivor or a missing class that its own commands printed for a place it
  reports as sound.
- A place it calls strong: for up to three of them, drawn the same way, five
  breaks are made by hand, at the first five lines a seeded shuffle picks that
  hold a comparison, a boolean, a number or a returned value. One that survives,
  and is not equivalent, is a miss.

### Pass

A run passes when all of these hold:

1. S1 to S6 are yes. S7 is recorded, and is not needed for the pass, until the
   product can answer it.
2. At least three findings are true, in at least two packages or source areas.
3. At most one checked finding in ten is false: none when fewer than ten were
   checked.
4. No package or layer is left out in silence.
5. The project's tracked files are as they were.

A subject passes when both its runs do. The whole passes when all four
subjects do. Anything less is reported as what it is, with the runs that
failed.

## Amendment 1, 10 December 2026, before the first run

The epic asks for the blind run on one outside repository per supported runner,
and the subjects above had none for Rstest. It applies to every run.

**Subject E is `xiangechen/chili3d`**, at `a7a176bab5706cb2376635ba7c070e37efbbd69e`: a
CAD application in a workspace of packages, one `rstest.config.ts` at the root,
583 test files by name, and `@rstest/core` `^0.12.6`, the version Sense is built
against. It was chosen from that metadata, with no source or test read. `rslib`
and `rspress` were passed over because `variance proves` was already measured
on them.

| Runner | Subject that stands for it | Also seen in |
| --- | --- | --- |
| Jest | B, `react-hook-form` | D, `swr` |
| Playwright | C, `actual`, a web application | B, D |
| Vitest | C, `actual`, its unit suites | A, this repository |
| Rstest | E, `chili3d` | |

No outside subject has Vitest as its only runner.

E gets two runs before the skill change and two after, like A, B and C, and its
runs come last in each round. The rule on replacing a subject covers its own
tests failing before anything is installed. It does not cover a `variance`
command that fails there: issue 2307 reports that `proves` judges no break under
Rstest, and if a run meets that, the run is kept and scored as it is.

The whole passes when all five subjects do.

## Amendment 2, 11 December 2026, before the second round

swr was opened for the after-change runs, so it can no longer stand for a
subject the skill was not tuned on. The second round needs a new held-out
subject with the same runners. It applies to the second round only.

**Subject D2 is `BabylonJS/Spector.js`**, at
`0e8d1fc6d127ed03c1dcc457858682e7de5115d7`: a WebGL debugger, one package in
TypeScript with an `mcp` folder beside it, `jest` `^30.5.2`, `@playwright/test`
`^1.65.0`, and 35 test files by name. It was chosen from that metadata, with no
source or test read. It takes D's place in the second round, and the rule on
replacing a subject covers it as it covered D.

The second round runs from one build of `origin/main` with the pull requests
that answer the first round's causes merged into it, named with its commit in
the round's record. Every subject is set up again from that build, its record
made again, and the skills are the ones that build ships. The request, the
agent, the limits, the scoring and the pass are unchanged.
