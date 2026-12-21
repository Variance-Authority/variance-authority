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
  /\ LET requested == Policy # "current-action" /\
                       (state.scenario.event = "pull_request" \/ Policy = "select-on-push")
         indexed == requested /\ Policy # "flag-only"
     IN state' = [state EXCEPT !.phase = "prepared", !.selection = requested,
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
                                           [] OTHER -> "unknown"]

Review ==
  /\ state.phase = "tested"
  /\ state' = [state EXCEPT !.phase = "reviewed", !.index = "checkout"]

Next == Take \/ Prepare \/ Run \/ Review

\* The task gives three observable outcomes independently of the flag or
\* index policy. Missing evidence permits the full run.
WarmPullRequestSelects ==
  state.phase = "tested" /\ state.scenario = [event |-> "pull_request", restored |-> "mainline"]
  => state.outcome = "selected" /\ state.files = {"affected"}

ColdPullRequestRunsAll ==
  state.phase = "tested" /\ state.scenario = [event |-> "pull_request", restored |-> "none"]
  => state.outcome = "full" /\ state.files = {"affected", "other"}

MainlineRunsAll ==
  state.phase = "tested" /\ state.scenario.event = "push"
  => state.outcome = "full" /\ state.files = {"affected", "other"}

Export ==
  IF state.phase # "tested" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    event |-> state.scenario.event, restored |-> state.scenario.restored,
    outcome |-> state.outcome, files |-> state.files
  ]))
====
