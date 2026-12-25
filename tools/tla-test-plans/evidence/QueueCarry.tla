----------------------------- MODULE QueueCarry -----------------------------
\* Promises: ../split-runs.md
\* Part: the merge queue, and landing its results. A queued commit's tests are split over
\*   shards; each shard runs its part, and what they ran is folded into the record the next
\*   selection reads. It comes between QueueHandoff, which splits the files, and ShardFold.
\* Question: which files did the shards run, and what does the record now say of each case?
\* If wrong: a file nobody ran counts as run and its failure lands on `main`, or a case is
\*   dated to a run that never ran it and is skipped on the next push.
\* Leaves out: which files need no run (QueueReuse), several parts folded together
\*   (ShardFold), the steps joined (QueueChain), and the later pushes (TopUpLifecycle).
\* Held by: `handBase` and `receiveBase` in `packages/cli/src/commands/carry-handed.ts` and
\*   `shardsOutput` in `shards-command.ts`, and `landSuite` in `journeys-command.ts`.
\*   `queue-placement.tla.integration.test.ts` replays the split up to what each shard ran, and
\*   `carry-lifecycle.tla.integration.test.ts` the one partial file. The rows after the base
\*   moves, and the next selection, are held there by the cases of TopUpLifecycle, not of this.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `count-on-mismatch`: a shard whose timings are not the planner's runs its share anyway,
\*     though the two may split the files differently.
\*   `hide-refusal-gaps`: the files of a shard that refused are not named.
\*   `land-unbound-placement`: results are folded whichever timings the shard split by.
\*   `promote-partial-file`: one case of a file ran, so the whole file is dated to this run.
\*   `reset-carried-alpha`: when the base moves, a row that was carried is dated to the base.
CONSTANTS Policy, Scenarios
VARIABLE state

\* The queue scenarios follow four test files; the carry scenario follows single cases.
QueueCases == {"a", "b", "c", "d"}
\* A stands for the last whole-file alpha run. B1 and B2 stand for two cases.
CarryCases == {"A", "B1", "B2", "main"}

\* The queue request comes from runner collection. Artifacts vary independently.
\* Whether the planner and the shard each hold the recorded timings that the split uses.
QueueInputs ==
  [matched |-> [plan |-> "known", shard |-> "known"],
   absent  |-> [plan |-> "none",  shard |-> "none"],
   missing |-> [plan |-> "known", shard |-> "none"],
   foreign |-> [plan |-> "none",  shard |-> "known"]]
QueueScenarios == DOMAIN QueueInputs
CarryScenarios == {"one case of an admitted file"}

\* The commit each case last ran at, before this push. `P` is a push, `M` a mainline commit.
Prior == [A |-> "P1", B1 |-> "M2", B2 |-> "M2", main |-> "M2"]
Completed == {"B1"}

Unbound == "unbound"
Init == \E scenario \in Scenarios :
  state = [scenario |-> scenario, phase |-> "new", admitted |-> {}, plannedRead |-> Unbound,
           placement |-> [read |-> Unbound, refused |-> FALSE, assigned |-> {}, ran |-> {}], foldRead |-> Unbound,
           folded |-> Prior, base |-> Prior, selected |-> {}]

Queue == state.scenario \in QueueScenarios
Input == IF Queue THEN QueueInputs[state.scenario] ELSE [plan |-> "restored", shard |-> "restored"]

Ask == /\ state.phase = "new"
       /\ state' = [state EXCEPT !.phase = "asked"]

AdmitFrom(files) ==
  /\ state.phase = "asked"
  /\ state' = [state EXCEPT !.phase = "admitted", !.plannedRead = Input.plan, !.admitted = files]
\* The planner says which files still need a run.
Admit == AdmitFrom(IF Queue THEN QueueCases ELSE {"B1", "B2"})

\* Placement hands its actual read and observed cases to the fold. A
\* successful placement of the admitted file can still run just one case,
\* and a shard that stops early runs none of what it was assigned.
PlaceFrom(assigned, completed) ==
  /\ state.phase = "admitted"
  /\ LET refuse == state.plannedRead # Input.shard /\ Policy # "count-on-mismatch"
     IN state' = [state EXCEPT !.phase = "placed",
                  !.placement = [read |-> Input.shard, refused |-> refuse,
                                 assigned |-> IF refuse THEN {} ELSE assigned,
                                 ran |-> IF refuse THEN {} ELSE assigned \cap completed]]
Place ==
  IF ~Queue THEN PlaceFrom({"B1", "B2"}, Completed)
  ELSE LET timed == IF Input.shard = "known" THEN {"b", "c", "d"} ELSE {"b", "d"}
       IN PlaceFrom(timed, QueueCases)

\* This fold check applies to both witness scopes. The queue witnesses stop
\* at runner placement. The carry witnesses also supply a case record.
Fold ==
  /\ state.phase = "placed"
  /\ LET placed == state.placement
         accepts == (~placed.refused /\ placed.read = state.plannedRead) \/ Policy = "land-unbound-placement"
         fresh == IF ~accepts \/ Queue THEN {}
                  ELSE IF Policy = "promote-partial-file" THEN state.admitted ELSE placed.ran
     IN state' = [state EXCEPT !.phase = "checked", !.foldRead = IF accepts THEN placed.read ELSE Unbound,
                  !.folded = [c \in CarryCases |-> IF c \in fresh THEN "P2" ELSE state.folded[c]]]

\* The record is moved onto the newer mainline, where only the mainline's own row changes.
UpdateBase ==
  /\ state.phase = "checked"
  /\ state' = [state EXCEPT !.phase = "ready",
               !.base = IF Queue \/ state.foldRead = Unbound THEN @
                        ELSE [state.folded EXCEPT !.main = "M3",
                              !.A = IF Policy = "reset-carried-alpha" THEN "M3" ELSE @]]

\* The next push removes the original alpha edit. TopUpLifecycle tells the two ways
\* it can, an ordinary repin and a rebase, apart; this fold comes before either. The whole-file observation remains at P1.
Value(c, at) == CASE c = "A" -> IF at = "P1" THEN 1 ELSE 0
                  [] c \in {"B1", "B2"} -> IF at = "P2" THEN 1 ELSE 0
                  [] OTHER -> IF at = "M3" THEN 2 ELSE 1
NextValue(c) == CASE c = "A" -> 0
                  [] c \in {"B1", "B2"} -> 1
                  [] OTHER -> 2
\* The next push selects: a case runs when what it covers differs from what it last ran on.
Select ==
  /\ state.phase = "ready"
  /\ state' = [state EXCEPT !.phase = "answered",
               !.selected = IF Queue THEN {} ELSE {c \in CarryCases : Value(c, state.base[c]) # NextValue(c)}]
Next == Ask \/ Admit \/ Place \/ Fold \/ UpdateBase \/ Select

\* Independent observations for the replay. A shard's placement refusal is a
\* known outcome. It supplies no measurements of the requested case outcomes.
QueueEvidence ==
  [matched |-> [ran |-> {"b", "c", "d"}, refused |-> FALSE],
   absent  |-> [ran |-> {"b", "d"}, refused |-> FALSE],
   missing |-> [ran |-> {}, refused |-> TRUE],
   foreign |-> [ran |-> {}, refused |-> TRUE]]
CarryEvidence == [A |-> "P1", B1 |-> "P2", B2 |-> "M2", main |-> "M3"]
Needed == {"A", "B2"}

Question(subject, kind) == <<subject, <<state.scenario>>, kind>>
Finding(q, outcome) == [subject |-> q[1], scope |-> q[2], question |-> q[3], outcome |-> outcome]
Placement == Question("shard 2", "placement")
\* Which reading the fold accepted the shard's results under. A fold that accepted none says so.
FoldedUnder == Question("shard 2", "reading")
QueueQuestions == {Question(c, "run") : c \in QueueCases}
RunFindings(files, unanswered, ran, refused) ==
  {Finding(Placement, IF refused THEN "refused" ELSE "placed")} \cup
  {Finding(Question(c, "run"), IF c \in ran THEN "ran" ELSE "not assigned") : c \in files \ unanswered}
\* What the shard has no result for: all of it when it refused, or a file it took and did not run.
Unanswered == IF state.placement.refused THEN state.admitted
              ELSE state.placement.assigned \ state.placement.ran
BaseFindings(base, selected) ==
  {Finding(Question(c, "standing"), base[c]) : c \in CarryCases} \cup
  {Finding(Question(c, "next selection"), IF c \in selected THEN "keep" ELSE "skip") : c \in CarryCases}

requested == IF state.phase = "new" THEN {}
             ELSE IF Queue THEN QueueQuestions \cup {Placement, FoldedUnder}
             ELSE {Question(c, k) : c \in CarryCases, k \in {"standing", "next selection"}}
pending == state.phase \notin {"new", "answered"}
published == state.phase = "answered"
readings ==
  IF ~published THEN {}
  ELSE IF Queue THEN LET evidence == QueueEvidence[state.scenario]
                     IN RunFindings(QueueCases, IF evidence.refused THEN QueueCases ELSE {},
                                    evidence.ran, evidence.refused)
                        \cup (IF evidence.refused THEN {} ELSE {Finding(FoldedUnder, Input.shard)})
  ELSE BaseFindings(CarryEvidence, Needed)
\* Keeps: ../promises/a-run-speaks-only-for-what-it-reached.md
claims ==
  IF ~published THEN {}
  ELSE IF Queue THEN RunFindings(state.admitted, Unanswered, state.placement.ran, state.placement.refused)
                     \cup (IF state.foldRead = Unbound THEN {} ELSE {Finding(FoldedUnder, state.foldRead)})
  ELSE BaseFindings(state.base, state.selected)
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF published /\ Queue /\ Policy # "hide-refusal-gaps"
          THEN {Question(c, "run") : c \in Unanswered}
               \cup (IF state.foldRead = Unbound THEN {FoldedUnder} ELSE {})
          ELSE {}

\* Results are folded only under the timings that the planner and the shard both used.
\* Keeps: ../promises/parts-of-one-run.md
BoundFold ==
  state.foldRead # Unbound =>
    /\ ~state.placement.refused
    /\ state.foldRead = state.plannedRead
    /\ state.foldRead = state.placement.read

\* Only the case that ran takes the new date.
\* Keeps: ../promises/every-row-names-its-run.md
PartialFold ==
  ~Queue /\ state.phase \in {"checked", "ready", "answered"} =>
    state.folded = [A |-> "P1", B1 |-> "P2", B2 |-> "M2", main |-> "M2"]

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [scenario |-> state.scenario],
   answers |-> IF Queue
     THEN [admitted |-> state.admitted,
           placement |-> [ran |-> state.placement.ran, refused |-> state.placement.refused]]
     ELSE [admitted |-> state.admitted, ran |-> state.placement.ran,
           landed |-> {c \in CarryCases : state.folded[c] = "P2"}]]))
=============================================================================
