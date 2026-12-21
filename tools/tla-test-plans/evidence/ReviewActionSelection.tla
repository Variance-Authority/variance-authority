---- MODULE ReviewActionSelection ----
EXTENDS Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

\* #1181. The Docusaurus pilot on PR #13347 restored an execution record
\* and selected 1 of 216 files after explicitly publishing the index.
\* Reduce that run to two files, one focused change and one checkout per job.
\* The cache either provides the mainline record or provides no evidence.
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
                       [] state.selection /\ state.record = "mainline" -> "selected"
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
\* later step mislays it. It answers nothing for a push, whose own run writes the record that
\* later pull requests read.
readings == IF state.phase # "restore"
               /\ state.scenario = [event |-> "pull_request", restored |-> "mainline"]
            THEN {Needed("affected", TRUE), Needed("other", FALSE)} ELSE {}
claims == IF state.outcome = "selected"
          THEN {Needed(file, file \in state.files) : file \in Suite \cup state.files} ELSE {}
gaps == IF state.outcome = "full" THEN {Question(file) : file \in state.files} ELSE {}

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
Accounted == Apex!Accounted
RefinesEvidence == Apex!Spec

Export ==
  IF state.phase # "tested" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    event |-> state.scenario.event, restored |-> state.scenario.restored,
    outcome |-> state.outcome, files |-> state.files
  ]))
====
