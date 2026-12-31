---- MODULE ReviewActionSelection ----
\* Promises: ../selection.md
\* Part: a pull request's CI job, where the review action prepares the checkout before the
\*   project's own test command. It comes after the record is restored and before the review.
\* Question: does the test command have all it needs to run only the affected files, and does a
\*   push to `main` still run every file?
\* If wrong: a pull request runs the whole suite, with a record or without one, the test step
\*   fails on a missing index, or `main` is recorded in part and later selections lack rows.
\* Leaves out: which files are affected (SelectionHandover, and StackedChange for a pull request
\*   into another's branch), a pull request's second push (TopUp), and the review written afterwards. RunInPart covers what it says of lost tests;
\*   no model covers the rest of it.
\* Held by: the steps of `.github/actions/variance/review/action.yml`, through
\*   `packages/cli/src/commands/review-action-selection.tla.integration.test.ts`, which runs
\*   their shell with Vitest and with Jest. It compares what the test command ran. The review
\*   step that follows is not replayed.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `current-action`: selection is never switched on, which is how the action behaved
\*     before it learned to.
\*   `flag-only`: selection is switched on, and no index is made for it to read.
\*   `select-on-push`: a push to `main` selects as well, so its record is not whole.
\*   `doubt-runs-all`: a pull request with no record runs every file.
CONSTANT Policy
VARIABLE state

\* #1181. The Docusaurus pilot on PR #13347 restored an execution record
\* and selected 1 of 216 files after explicitly publishing the index.
\* Reduce that run to two files, one focused change and one checkout per job.
\* The cache provides the mainline record or nothing. Without it the index's imports say which test
\* the change reaches, and here they name the same one.
Scenarios == {
  [event |-> "pull_request", restored |-> "mainline"],
  [event |-> "pull_request", restored |-> "none"],
  [event |-> "push", restored |-> "mainline"]
}
Suite == {"affected", "other"}

Init ==
  \E scenario \in Scenarios:
    state = [scenario |-> scenario, phase |-> "restore", index |-> "none",
             record |-> "none", selection |-> FALSE, outcome |-> "pending", files |-> {}]

\* carry take leaves the execution record in place for the runner.
Take ==
  /\ state.phase = "restore"
  /\ state' = [state EXCEPT !.phase = "taken", !.record = state.scenario.restored]

\* The carry output identifies a PR even when the cache missed.
Prepare ==
  /\ state.phase = "taken"
  /\ LET selecting == Policy # "current-action" /\
                       (state.scenario.event = "pull_request" \/ Policy = "select-on-push")
         indexed == selecting /\ Policy # "flag-only"
     IN state' = [state EXCEPT !.phase = "prepared", !.selection = selecting,
                              !.index = IF indexed THEN "checkout" ELSE "none"]

\* The wrapper sees the flag, the checkout's index and the carried record
\* when the test command begins. The review's later indexing cannot help.
Run ==
  /\ state.phase = "prepared"
  /\ LET outcome == CASE state.selection /\ state.index = "none" -> "missing-index"
                       [] state.selection /\ (state.record = "mainline" \/ Policy # "doubt-runs-all") -> "selected"
                       [] OTHER -> "full"
     IN state' = [state EXCEPT !.phase = "tested", !.outcome = outcome,
                              !.files = CASE outcome = "selected" -> {"affected"}
                                           [] outcome = "full" -> Suite
                                           [] OTHER -> {}]

Review ==
  /\ state.phase = "tested"
  /\ state' = [state EXCEPT !.phase = "reviewed", !.index = "checkout"]

Next == Take \/ Prepare \/ Run \/ Review

\* The question is posed when the test step begins: does this file have to run here? A selected
\* run answers it for every file, the ones left out too. A full run answers none and runs them
\* all as gaps. A command that stops on the missing index does neither.
Question(file) == <<file, "this run", "has to run">>
Needed(file, answer) == [subject |-> file, scope |-> "this run",
                         question |-> "has to run", outcome |-> answer]
pending == state.phase = "prepared"
published == state.phase \in {"tested", "reviewed"}
requested == IF pending \/ published THEN {Question(file) : file \in Suite} ELSE {}

\* The restored mainline record answers for a pull request cut from it, and still does when a
\* later step mislays it. Where none was restored, the checkout's imports answer. Neither
\* answers for a push, whose own run writes the record that
\* later pull requests read.
readings == IF state.phase # "restore"
               /\ state.scenario.event = "pull_request"
            THEN {Needed("affected", TRUE), Needed("other", FALSE)} ELSE {}
\* Keeps: ../promises/skip-only-on-evidence.md
claims == IF state.outcome = "selected"
          THEN {Needed(file, file \in state.files) : file \in Suite \cup state.files} ELSE {}
\* Keeps: ../promises/nothing-lost-silently.md
\* Keeps: ../promises/every-run-has-a-reason.md
\* Keeps: ../promises/the-best-signal-available.md
gaps == IF state.outcome = "full" THEN {Question(file) : file \in state.files} ELSE {}

Export ==
  IF state.phase # "tested" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [event |-> state.scenario.event, restored |-> state.scenario.restored],
    answers |-> [outcome |-> state.outcome, files |-> state.files]
  ]))
====
