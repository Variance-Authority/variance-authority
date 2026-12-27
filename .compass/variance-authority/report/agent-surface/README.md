# Agent surface

«gateway»

## Responsibility

Answers an agent's questions about evidence somebody else produced, as a set of
tools that read and never act.

## Bounded context

[Report](../../DOMAIN.md#report)

## Inputs and outputs

In: whatever was already read — the run artifact, a live suite held in a
watching process, the executions an application used by hand reported to it,
**attention** journals and **scenario** evidence from
[`runtime`](../../runtime/README.md), presentation readings from
[`presentation`](../../presentation/README.md), the execution index from
[`reach`](../../reach/README.md), a workspace's published names, and the
decisions and concerns a review deployment recorded, read with its share token
from [`review`](../../review/README.md) — supplied
per request so an agent that has just re-run is answered from the new evidence
rather than the one loaded at start-up.

Out: a paragraph per question, in the sentence a person would want, with a file
path on the end. Plus the tool listing itself, in the order an agent meets the
tools in, and whatever a client needs told before it has called anything.

## Depends on

- [`run report`](../run-report/README.md) — the subject every report tool answers about
- [`intent adjudication`](../intent-adjudication/README.md) — the one tool that
  takes an agent's own account in

## Used by

- [`person reading`](../person-reading/README.md) — the same answers, printed at a terminal

## Boundary

A tool exposes evidence and does nothing else. None of them runs a test,
rerenders a **subject**, changes a **baseline**, or infers evidence that is not
there: a missing field is a tool error rather than an empty subject, because
answering about a domain nobody supplied would invent the one fact the answer
exists to carry. Every answer is a pure function from something already read to
text, separately from the framing, so the only question worth asking about one —
*does this help an agent fix the thing?* — stays cheap to ask.

It holds exactly one prior invocation, in memory, and calls it that. Comparing
the current state with the one held from the previous call is a session question
about a process that is still running; it is not a record, it survives nothing,
and the first call says so rather than answering with an empty difference.

The ordering is the design. The listing tool comes first because every other
tool takes an argument it printed; the tool that groups a run into decisions
comes early because an agent walking a run's changed subjects one at a time
spends a call on each to learn what one call says. The tools that answer about
the suite come before the ones that narrow to a subject, and the tool that
previews what accepting would record comes last, because an agent that has not
read what changed has no shape to ask about.

One answer is not asked for: a host may call the gateway after each of the
agent's own reads, and the agent is given a map of a large file before its text.
It refuses nothing, and the same read asked again is the text. It is off until
the project's own agent settings turn it on, which one person may do for
everybody who works in the project: the installer that writes the setting shows
each line first, and takes out again only what it wrote.

It owns no format. The artifact it reads is defined elsewhere precisely so that
a format with several readers does not bend towards this one.

The same contract serves a second subject that is not a run at all: a
workspace's published names, ranked by how many packages import each one,
answering what a name is, where it is declared, what its signature is and who
reaches for it. It re-reads on every request, because the agent asking is the
agent that just edited the file, and a workspace caught mid-edit leaves the
previous reading standing — stale rather than wrong.

## Implementation coordinates

- `packages/mcp/src/tools/tool.ts` — `Tool`, `Served`, `ToolInvocation`, `stringArg`
- `packages/mcp/src/tools.ts` — the sets, their order, and the lift that puts
  several subjects behind one connection
- `packages/mcp/src/tools/` — one module per answer
- `packages/mcp/src/tools/ran.ts`, `packages/mcp/src/tools/cut.ts` — what an application used by hand ran, and the cut its regions are named from
- `packages/mcp/src/tools/diff.ts` — the one stateful tool, and the single prior invocation it holds
- `packages/cli/src/commands/hook.ts` — answers an agent's host after a tool call, with the skeleton of a large file in place of its text, or a note beside a search for a declared name, which `packages/cli/src/commands/hook-search.ts` reads off the command, standing where `packages/cli/src/commands/hook-shell.ts` says it ran, and `packages/cli/src/commands/hook-note.ts` answers from the source index; `packages/cli/src/commands/hook-call.ts` alone knows the host's payload, and `packages/package/src/outline.ts` reads the file
- `packages/cli/src/commands/init.ts` — shows and writes the agent's guidance and the hook's setting on approval, and takes them out; `packages/cli/src/commands/project-file.ts` reads and replaces a file, and `packages/cli/src/commands/text-edit.ts` applies an edit to its text; `packages/cli/src/commands/init-plan.ts` decides each file's edits, what is written and what is said, from `packages/cli/src/commands/init-agents-md.ts` and `packages/cli/src/commands/init-settings.ts`
- `packages/help/src/tools.ts`, `packages/help/src/tools/` — the questions asked of a workspace
- `packages/help/src/tools/discover-names.ts` — what each file declares and imports by name, asked of the source index's parses in one native pass (`namesFilterOf`); `packages/help/src/tools/discover.ts` crosses whole sets of files on it
- `packages/help/src/tools/intersection.ts` — crosses whole questions, each through the uncapped file set `Tool.files` answers

## Diagram

```mermaid
flowchart LR
  RR[run report] --> AG[agent surface]
  IA[intent adjudication] --> AG
  RUN[runtime] -->|attention, scenarios| AG
  PRS[presentation] -->|presentation readings| AG
  RCH[reach] -->|execution index| AG
  AG --> PR[person reading]
  AG --> A([an agent])
```
