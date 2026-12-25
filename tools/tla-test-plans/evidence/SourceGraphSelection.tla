------------------------ MODULE SourceGraphSelection ------------------------
\* Promises: ../selection.md
\* Part: choosing tests in `variance select`, before anything runs, when a change updates an npm
\*   package or the record of a test is missing or incomplete.
\* Question: the record says what a test ran, and only the import graph can say that it uses the
\*   updated package. May this one test be skipped?
\* Leaves out: ordinary code (SelectionHandover), and packages reached through a setup file or
\*   through other packages (SelectionOutsideReach).
\* Held by: `selectOutput` in `packages/cli/src/commands/select-command.ts`, through
\*   `select-install-graph.tla.integration.test.ts` beside it, in a real project recorded with
\*   Vitest. The graph is kept old by holding its lock.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `trust-old-graph`: a graph made of an older checkout is believed about the package.
\*   `trust-missing-record`: a test with no whole record is skipped as if it were clear.
\*   `drop-gap`: a test nobody can answer for is skipped instead of run.
CONSTANT Policy
VARIABLE state

\* The discovery and outcome come from the scenario, independent of the
\* selector's policy. "gap" means the input cannot support a skip decision.
\* `bump` is that a package was updated, `importer` that this test imports it, `evidence` what
\* can be known, and `fails` whether the test would fail.
Input(name, record, graph, bump, importer, evidence, fails) ==
  [name |-> name, record |-> record, graph |-> graph, bump |-> bump,
   importer |-> importer, evidence |-> evidence, fails |-> fails]

Inputs == {
  Input("no recording", "absent", "current", FALSE, FALSE, "gap", FALSE),
  Input("incomplete recording", "partial", "current", FALSE, FALSE, "gap", TRUE),
  Input("old graph with a package bump", "whole", "old", TRUE, FALSE, "gap", TRUE),
  Input("current graph with an importer", "whole", "current", TRUE, TRUE, "keep", TRUE),
  Input("current graph without an importer", "whole", "current", TRUE, FALSE, "skip", FALSE),
  Input("old graph with no package bump", "whole", "old", FALSE, FALSE, "skip", FALSE)
}

Init == \E input \in Inputs :
  state = [input |-> input, phase |-> "new", decision |-> "none", admits |-> FALSE]

Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "asked"]

\* The record and the graph are read.
Observe == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "observed"]

\* The decision on trial: keep the test, skip it, or say that the evidence cannot tell.
Admission(input) ==
  CASE input.record # "whole" -> IF Policy = "trust-missing-record" THEN "skip" ELSE "gap"
    [] input.bump /\ input.graph # "current" /\ Policy # "trust-old-graph" -> "gap"
    [] input.bump /\ input.importer -> "keep"
    [] OTHER -> "skip"

Answer == /\ state.phase = "observed"
          /\ LET decision == Admission(state.input)
             IN state' = [state EXCEPT !.phase = "answered", !.decision = decision,
                           !.admits = decision # "skip" /\ ~(decision = "gap" /\ Policy = "drop-gap")]

Next == Ask \/ Observe \/ Answer

\* One runner-discovered test, asked relative to its candidate and recording.
Scope == <<state.input.name, "candidate", state.input.record>>
Question == <<"discovered test", Scope, "admission">>
Finding(decision) == [subject |-> Question[1], scope |-> Scope, question |-> Question[3], outcome |-> decision]
requested == IF state.phase = "new" THEN {} ELSE {Question}
pending == state.phase \in {"asked", "observed"}
published == state.phase = "answered"
readings == IF state.phase \in {"observed", "answered"} /\ state.input.evidence # "gap"
            THEN {Finding(state.input.evidence)} ELSE {}
\* Keeps: ../promises/skip-only-on-evidence.md
claims == IF published /\ state.decision # "gap" THEN {Finding(state.decision)} ELSE {}
\* Keeps: ../promises/nothing-lost-silently.md
gaps == IF published /\ state.decision = "gap" THEN {Question} ELSE {}

\* A test runs when nobody can say that it is clear.
\* Keeps: ../promises/skip-only-on-evidence.md
\* Keeps: ../promises/doubt-costs-what-the-place-can-pay.md
AdmitsWhileUnresolved == published /\ gaps # {} => state.admits
\* Keeps: ../promises/skip-only-on-evidence.md
NoMissedFailure == published /\ state.input.fails => state.admits

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [name |-> state.input.name, fails |-> state.input.fails],
   answers |-> [decision |-> state.decision, admits |-> state.admits]]))
=============================================================================
