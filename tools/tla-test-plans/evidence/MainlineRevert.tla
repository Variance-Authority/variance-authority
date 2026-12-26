------------------------- MODULE MainlineRevert -------------------------
\* Promises: ../main-branch.md
\* Part: a run of the main branch failed, and the action answers it, once for each red run.
\* Question: for each merge in the break, is its revert to be opened now?
\* If wrong: a sound merge is taken out, a person who said no is asked again, or the main
\*   branch stays red and nobody is told why.
\* Leaves out: how the merge is found. `variance culprit` decides that, and is asked once per
\*   red run. Who merges the revert: a person does.
\* Held by: `.github/actions/variance/revert/revert.mjs`, through
\*   `packages/cli/src/commands/mainline-revert.tla.integration.test.ts`.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `revert-the-tip`: the merge the red run is on is taken out, and nobody asks which one did it.
\*   `look-once`: the main branch and its pull requests are read before the search and not after.
\*   `ask-again`: only an open revert counts, so one that a person closed is opened again.
\*   `undo-anything`: a revert, a released merge and one that conflicts are reverted as well.
\*   `all-or-nothing`: one test the search could not decide holds back the merge it did name.
\*   `silent`: the step finds the revert already there and says nothing.
CONSTANT Policy
VARIABLE state

\* Two merges are in the break. `broke` broke the main branch. `after` is sound, landed on
\* the red main branch, and is the one the red run is on.
Merges == {"broke", "after"}

\* kind: what `broke` is. verdict: what the search finds; `partly` names `broke` for one test
\* and leaves another undecided. revert: a pull request that already reverts `broke`.
\* meanwhile: what happens on GitHub during the search, which runs tests for minutes.
Start(kind, verdict, revert) ==
  [kind |-> kind, verdict |-> verdict, revert |-> revert, meanwhile |-> "nothing",
   at |-> "green", opened |-> {}, needless |-> {}, unsettled |-> {}]
Init == state \in
  {Start(kind, "merge", "none") : kind \in {"plain", "revert", "released", "conflicts"}}
  \cup {Start("plain", verdict, "none") : verdict \in {"flake", "undecided", "partly"}}
  \cup {Start("plain", "merge", revert) : revert \in {"open", "closed"}}

Say(opened, needless, unsettled) ==
  state' = [state EXCEPT !.at = "said", !.opened = opened, !.needless = needless,
                         !.unsettled = unsettled]

RunFails == state.at = "green" /\ state' = [state EXCEPT !.at = "red"]

Look == state.at = "red" /\ state' = [state EXCEPT !.at = "searching"]

\* The main branch turns green, or another run opens the same revert.
World == /\ state.at = "searching"
         /\ state.kind = "plain" /\ state.verdict = "merge" /\ state.revert = "none"
         /\ state.meanwhile = "nothing"
         /\ \E event \in {"green", "opened"} : state' = [state EXCEPT !.meanwhile = event]

Green == state.meanwhile = "green" /\ Policy # "look-once"
Asked == \/ state.meanwhile = "opened" /\ Policy # "look-once"
         \/ state.revert = "open"
         \/ state.revert = "closed" /\ Policy # "ask-again"
ForAPerson == state.kind # "plain" /\ Policy # "undo-anything"

Answer ==
  /\ state.at = "searching"
  /\ CASE Policy = "revert-the-tip" -> Say({"after"}, {"broke"}, {})
       [] Green -> Say({}, Merges, {})
       [] state.verdict = "flake" -> Say({}, Merges, {})
       [] \/ state.verdict = "undecided"
          \/ state.verdict = "partly" /\ Policy = "all-or-nothing" -> Say({}, {}, Merges)
       [] Asked -> IF Policy = "silent" THEN Say({}, {}, {}) ELSE Say({}, Merges, {})
       [] ForAPerson -> Say({}, {"after"}, {"broke"})
       [] state.verdict = "partly" -> Say({"broke"}, {}, {"after"})
       [] OTHER -> Say({"broke"}, {"after"}, {})

Next == RunFails \/ Look \/ World \/ Answer

Finding(merge, now) ==
  [subject |-> merge, scope |-> "this break", question |-> "open its revert now",
   outcome |-> now]
published == state.at = "said"
pending == state.at \in {"red", "searching"}

\* What is there to see, each from its own place.
Searched == state.at \in {"searching", "said"}
RevertExists ==
  state.at # "green" /\ (state.revert \in {"open", "closed"} \/ state.meanwhile = "opened")
When(seen, findings) == IF seen THEN findings ELSE {}
requested == When(state.at # "green",
  {<<merge, "this break", "open its revert now">> : merge \in Merges})
readings ==
  When(state.meanwhile = "green", {Finding(merge, FALSE) : merge \in Merges})
  \cup When(RevertExists, {Finding("broke", FALSE)})
  \cup When(Searched /\ state.verdict = "flake", {Finding(merge, FALSE) : merge \in Merges})
  \cup When(Searched /\ state.verdict = "merge", {Finding("after", FALSE)})
  \cup When(/\ Searched /\ state.verdict \in {"merge", "partly"} /\ state.kind = "plain"
            /\ ~RevertExists /\ state.meanwhile # "green", {Finding("broke", TRUE)})
\* Keeps: ../promises/a-break-comes-with-its-revert.md
\* Keeps: ../promises/answer-what-can-be-answered.md
claims == {Finding(merge, TRUE) : merge \in state.opened}
          \cup {Finding(merge, FALSE) : merge \in state.needless}
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == {<<merge, "this break", "open its revert now">> : merge \in state.unsettled}

Export == published => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [kind |-> state.kind, verdict |-> state.verdict, revert |-> state.revert,
                 meanwhile |-> state.meanwhile],
   answers |-> [opened |-> "broke" \in state.opened,
                broke |-> CASE "broke" \in state.opened -> "opened"
                            [] "broke" \in state.needless -> "needless"
                            [] OTHER -> "unsettled",
                after |-> IF "after" \in state.needless THEN "needless" ELSE "unsettled"]]))
=========================================================================
