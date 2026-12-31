------------------------- MODULE MainlineRevert -------------------------
\* Promises: ../main-branch.md
\* Part: a job of a run of the main branch failed, and the action answers it in that job.
\* Question: for each merge in the break, is its revert to be opened now?
\* If wrong: a sound merge is taken out, a person who said no is asked again, or the main
\*   branch stays red and nobody is told why.
\* Leaves out: how the merge is found. `variance culprit` decides that, and is asked once per
\*   failed job. How the revert is made: GitHub makes it. Who merges it: never this step. Two
\*   jobs that answer within the same seconds: each can open a revert, and one of them has to be closed.
\* Held by: `.github/actions/variance/revert/decision.mjs` and `revert.mjs` beside it, through
\*   `packages/cli/src/commands/mainline-revert.tla.integration.test.ts`.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `wait-for-the-run`: the search starts when every job of the run has ended.
\*   `revert-the-tip`: the merge the red run is on is taken out, and nobody asks which one did it.
\*   `look-once`: the main branch and its pull requests are read before the search and not after.
\*   `ask-again`: only an open revert counts, so one that a person closed is opened again.
\*   `one-each`: a revert is opened while the revert of another merge is open.
\*   `undo-anything`: a merge whose revert has to be judged first is reverted as well.
\*   `all-or-nothing`: one test the search could not decide holds back the merge it did name.
\*   `silent`: the step finds the revert already there and says nothing.
\*   `no-answer-is-no`: a search that did not run is read as one that found no merge.
CONSTANT Policy
VARIABLE state

\* Two merges are in the break. `broke` broke the main branch. `after` landed on the red main
\* branch, is the one the red run is on, and is sound unless the search finds `both`.
Merges == {"broke", "after"}

\* kind: what `broke` is; `direct` was pushed with no pull request, and `conflicts` changed
\* lines that later work changed too, so GitHub cannot revert it. verdict: what the search finds; `partly` names `broke` for one test
\* and leaves another undecided, and `none` is a search that did not run. revert: a pull
\* request that already reverts `broke`, or, as `other`, an open one that reverts a merge the
\* search did not name. run: whether other jobs of the run still go. meanwhile: what happens
\* on GitHub during the search, which runs tests for minutes.
Start(kind, verdict, revert) ==
  [kind |-> kind, verdict |-> verdict, revert |-> revert, meanwhile |-> "nothing",
   run |-> "going", at |-> "green", opened |-> {}, needless |-> {}, unsettled |-> {}]
Init == state \in
  {Start(kind, "merge", "none") : kind \in {"plain", "revert", "released", "conflicts", "direct"}}
  \cup {Start("plain", verdict, "none") : verdict \in {"flake", "order", "environment", "undecided", "partly", "both", "none"}}
  \cup {Start("plain", "merge", revert) : revert \in {"open", "closed", "other"}}
  \cup {Start("plain", "both", revert) : revert \in {"open", "closed"}}
  \cup {Start("conflicts", "both", "none")}

Say(opened, needless, unsettled) ==
  state' = [state EXCEPT !.at = "said", !.opened = opened, !.needless = needless,
                         !.unsettled = unsettled]

JobFails == state.at = "green" /\ state' = [state EXCEPT !.at = "red"]
RunEnds == state.at # "green" /\ state.run = "going" /\ state' = [state EXCEPT !.run = "over"]

Look == /\ state.at = "red"
        /\ state.run = "over" \/ Policy # "wait-for-the-run"
        /\ state' = [state EXCEPT !.at = "searching"]

\* The main branch turns green, or another job, of this run or the next, opens a revert.
World == /\ state.at = "searching"
         /\ state.kind = "plain" /\ state.verdict = "merge" /\ state.revert = "none"
         /\ state.meanwhile = "nothing"
         /\ \E event \in {"green", "opened", "other"} : state' = [state EXCEPT !.meanwhile = event]

Seen(events) == state.meanwhile \in events /\ Policy # "look-once"
Blameless == state.verdict \in {"flake", "order", "environment"}
Open == \/ state.revert = "open" \/ Seen({"opened"})
        \/ (state.revert = "other" \/ Seen({"other"})) /\ Policy # "one-each"
Closed == state.revert = "closed" /\ Policy # "ask-again"
ForAPerson == state.kind # "plain" /\ Policy # "undo-anything"
\* What is left to open when `broke` cannot be.
Second == IF state.verdict = "both" THEN {"after"} ELSE {}

Answer ==
  /\ state.at = "searching"
  /\ CASE Policy = "revert-the-tip" -> Say({"after"}, {"broke"}, {})
       [] Seen({"green"}) -> Say({}, Merges, {})
       [] Blameless \/ (state.verdict = "none" /\ Policy = "no-answer-is-no") -> Say({}, Merges, {})
       [] \/ state.verdict \in {"undecided", "none"}
          \/ state.verdict = "partly" /\ Policy = "all-or-nothing" -> Say({}, {}, Merges)
       [] Open -> IF Policy = "silent" THEN Say({}, {}, {}) ELSE Say({}, Merges, {})
       [] Closed -> Say(Second, Merges \ Second, {})
       [] ForAPerson -> Say(Second, {"after"} \ Second, {"broke"})
       [] state.verdict = "partly" -> Say({"broke"}, {}, {"after"})
       [] state.verdict = "both" /\ Policy = "one-each" -> Say(Merges, {}, {})
       [] OTHER -> Say({"broke"}, {"after"}, {})

Next == JobFails \/ RunEnds \/ Look \/ World \/ Answer

Finding(merge, now) ==
  [subject |-> merge, scope |-> "this break", question |-> "open its revert now",
   outcome |-> now]
published == state.at = "said"
pending == state.at \in {"red", "searching"}

\* What is there to see, each from its own place.
Searched == state.at \in {"searching", "said"}
Reverted == state.revert \in {"open", "closed"} \/ state.meanwhile = "opened"
\* A merge the search named, and nothing leaves to be judged first.
Named(merge) == Searched /\ IF merge = "after" THEN state.verdict = "both"
  ELSE state.verdict \in {"merge", "partly", "both"} /\ state.kind = "plain"
\* The revert of another merge is open.
Waits(merge) == \/ state.revert = "other" \/ state.meanwhile = "other"
                \/ state.opened \ {merge} # {}
                \/ merge = "after" /\ (state.revert = "open" \/ state.meanwhile = "opened")
When(seen, findings) == IF seen THEN findings ELSE {}
requested == When(state.at # "green",
  {<<merge, "this break", "open its revert now">> : merge \in Merges})
readings ==
  When(state.meanwhile = "green", {Finding(merge, FALSE) : merge \in Merges})
  \cup When(state.at # "green" /\ Reverted, {Finding("broke", FALSE)})
  \cup When(Searched /\ Blameless, {Finding(merge, FALSE) : merge \in Merges})
  \cup When(Searched /\ state.verdict = "merge", {Finding("after", FALSE)})
  \cup When(state.meanwhile # "green",
            {Finding(merge, ~Waits(merge)) : merge \in {one \in Merges : Named(one) /\ ~(one = "broke" /\ Reverted)}})
\* Keeps: ../promises/a-break-comes-with-its-revert.md
\* Keeps: ../promises/answer-what-can-be-answered.md
claims == {Finding(merge, TRUE) : merge \in state.opened}
          \cup {Finding(merge, FALSE) : merge \in state.needless}
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == {<<merge, "this break", "open its revert now">> : merge \in state.unsettled}

\* A red job is answered while the rest of the run goes on.
\* Keeps: ../promises/a-break-comes-with-its-revert.md
StartsAtRed == state.at = "red" => ENABLED Look

\* The laws hold the answer to the same claims once the run is over, so the replay meets a run that goes on.
Export == state.run = "going" /\ published => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [kind |-> state.kind, verdict |-> state.verdict, revert |-> state.revert,
                 meanwhile |-> state.meanwhile],
   answers |-> [opened |-> "broke" \in state.opened,
                broke |-> CASE "broke" \in state.opened -> "opened"
                            [] "broke" \in state.needless -> "needless"
                            [] OTHER -> "unsettled",
                after |-> CASE "after" \in state.opened -> "opened"
                            [] "after" \in state.needless -> "needless"
                            [] OTHER -> "unsettled"]]))
=========================================================================
