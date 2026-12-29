------------------------ MODULE SourceGraphSelection ------------------------
\* Promises: ../selection.md
\* Part: choosing tests in `variance select`, before anything runs, when a change updates an npm
\*   package or the record of a test is missing or incomplete.
\* Question: the record says what a test ran, and only the import graph can say that it uses the
\*   updated package. Does this one test run, and is a failure it would have shown ever lost?
\* If wrong: a test that the evidence reaches is left out, a doubt runs tests nothing points at,
\*   or a failure left out of the pull request is named nowhere and found by nobody.
\* Leaves out: ordinary code (SelectionHandover), and packages reached through a setup file or
\*   through other packages (SelectionOutsideReach).
\* Held by: `selectOutput` in `packages/cli/src/commands/select-command.ts`, through
\*   `select-install-graph.tla.integration.test.ts` beside it, in a real project recorded with
\*   Vitest. The published graph is kept old by holding the lock its update takes.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `trust-old-graph`: a published graph made of an older checkout is believed when it shows no importer.
\*   `trust-missing-record`: a test whose record is incomplete is skipped as if it were clear.
\*   `drop-gap`: a test whose record is incomplete is reported as such, and not run.
\*   `name-reached`: a test that imports the package is left out, and the lockfile named instead.
\*   `doubt-runs-all`: a missing record or an unread lockfile runs the test, though nothing reaches it.
\*   `name-nothing`: the lockfile that reaches no test is not named.
\*   `select-on-main`: the push to `main` selects too, by the same evidence.
CONSTANT Policy
VARIABLE state

\* `graph` is the published graph: "older" was made before the test imported the package, and
\* "old" after it, and neither can be updated where it lies. `lockfile` is whether the install can
\* be read, `bump` that a package was updated, `importer` that this checkout's test imports it, and
\* `fails` whether the test would fail. `evidence` is what can be known, written out apart
\* from the selector's policy:
\*   keep        the change reaches the test
\*   skip        the change does not reach it
\*   unfinished  the test's last run did not finish, so it has to run again
\*   unplaced    nothing says which tests the updated package reaches
Input(name, record, graph, lockfile, bump, importer, evidence, fails) ==
  [name |-> name, record |-> record, graph |-> graph, lockfile |-> lockfile, bump |-> bump,
   importer |-> importer, evidence |-> evidence, fails |-> fails]

Inputs == {
  Input("no recording", "absent", "current", "read", FALSE, FALSE, "skip", FALSE),
  Input("incomplete recording", "partial", "current", "read", FALSE, FALSE, "unfinished", TRUE),
  Input("old graph from before the import", "whole", "older", "read", TRUE, TRUE, "keep", TRUE),
  Input("old graph with an importer", "whole", "old", "read", TRUE, TRUE, "keep", TRUE),
  Input("current graph with an importer", "whole", "current", "read", TRUE, TRUE, "keep", TRUE),
  Input("current graph without an importer", "whole", "current", "read", TRUE, FALSE, "skip", FALSE),
  Input("old graph with no package bump", "whole", "older", "read", FALSE, FALSE, "skip", FALSE),
  Input("lockfile nobody can read", "whole", "current", "unread", TRUE, TRUE, "unplaced", TRUE)
}

Init == \E input \in Inputs :
  state = [input |-> input, phase |-> "new", decision |-> "none", admits |-> FALSE,
           named |-> FALSE, onMain |-> FALSE]

Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "asked"]

\* The record and the graph are read.
Observe == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "observed"]

\* An install that cannot be read does not say which package moved, so no importer can be asked for.
Unsure(input) == input.lockfile = "unread"
\* Where the published graph cannot be updated, a copy of it is brought up to the checkout and asked.
Shown(input) == input.importer /\ ~(Policy = "trust-old-graph" /\ input.graph = "older")
\* The decision on trial, in the words of `evidence`. A test with no record is judged by its imports.
Decision(input) ==
  CASE input.record = "partial" -> IF Policy = "trust-missing-record" THEN "skip" ELSE "unfinished"
    [] Unsure(input) -> "unplaced"
    [] input.bump /\ Shown(input) -> IF Policy = "name-reached" THEN "unplaced" ELSE "keep"
    [] OTHER -> "skip"
Runs(input, decision) ==
  \/ decision = "keep"
  \/ decision = "unfinished" /\ Policy # "drop-gap"
  \/ Policy = "doubt-runs-all" /\ (decision = "unplaced" \/ input.record = "absent")

\* `named` is that the answer names the lockfile as a change that may reach a test it does not show.
Answer == /\ state.phase = "observed"
          /\ LET decision == Decision(state.input)
             IN state' = [state EXCEPT !.phase = "answered", !.decision = decision,
                           !.admits = Runs(state.input, decision),
                           !.named = decision = "unplaced" /\ Policy # "name-nothing"]

\* The change lands, and the push to `main` asks for no selection, so every test runs.
Land == /\ state.phase = "answered"
        /\ state' = [state EXCEPT !.phase = "landed",
                       !.onMain = Policy # "select-on-main" \/ state.admits]

Next == Ask \/ Observe \/ Answer \/ Land

\* One runner-discovered test, asked relative to its candidate and recording.
Scope == <<state.input.name, "candidate", state.input.record>>
Question == <<"discovered test", Scope, "admission">>
Finding(decision) == [subject |-> Question[1], scope |-> Scope, question |-> Question[3], outcome |-> decision]
requested == IF state.phase = "new" THEN {} ELSE {Question}
pending == state.phase \in {"asked", "observed"}
published == state.phase \in {"answered", "landed"}
Known == {"keep", "skip"}
readings == IF state.phase \in {"observed", "answered", "landed"} /\ state.input.evidence \in Known
            THEN {Finding(state.input.evidence)} ELSE {}
\* Keeps: ../promises/skip-only-on-evidence.md
\* Keeps: ../promises/the-best-signal-available.md
claims == IF published /\ state.decision \in Known THEN {Finding(state.decision)} ELSE {}
\* Keeps: ../promises/nothing-lost-silently.md
gaps == IF published /\ state.decision \notin Known THEN {Question} ELSE {}

\* A test that evidence points at runs. To name the doubt instead is not enough.
Pointed == {"keep", "unfinished"}
\* Keeps: ../promises/skip-only-on-evidence.md
RunsWhereEvidenceReaches == published /\ state.input.evidence \in Pointed => state.admits
\* Nothing else runs.
\* Keeps: ../promises/a-doubt-adds-no-tests.md
\* Keeps: ../promises/every-run-has-a-reason.md
DoubtAddsNoTest == published /\ state.admits => state.input.evidence \in Pointed
\* A failing test that was left out has the changed file named in the answer.
\* Keeps: ../promises/nothing-lost-silently.md
MissIsNamed == published /\ state.input.fails /\ ~state.admits => state.named
\* And `main` runs it.
\* Keeps: ../promises/the-main-branch-stays-green.md
MissIsCaught == state.phase = "landed" /\ state.input.fails /\ ~state.admits => state.onMain

\* A test left out reads the same in the answer whether it is clear or unplaced. `named` parts them.
Printed == CASE state.decision = "unfinished" -> "gap"
             [] state.admits -> "keep"
             [] OTHER -> "skip"
Export == IF state.phase # "answered" THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [name |-> state.input.name, fails |-> state.input.fails],
   answers |-> [decision |-> Printed, admits |-> state.admits, named |-> state.named]]))
=============================================================================
