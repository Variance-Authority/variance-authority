--------------------- MODULE QueueChain ---------------------
\* Promises: ../split-runs.md
\* Part: the merge queue from end to end, on the commit that is about to become `main`.
\* Question: does every test file the queued commit needs end up run, answered by an earlier
\*   run, or named as still open?
\* If wrong: each step is right by itself and a file is lost between two of them. No shard
\*   runs it, nobody is told, and its failure lands on `main`.
\* Leaves out: how each step decides, which is QueueReuse, QueueHandoff, QueueCarry and
\*   ShardFold, joined here; and whether a test passed, since the record says that it ran.
\* Held by: `selectSuite`, `shardsOutput` and `landSuite` in `packages/cli/src/commands/`,
\*   through `queue-chain.tla.integration.test.ts` there. The replay takes one history, a
\*   change made and reverted on `main`, and three fates of the second shard: it runs, stops
\*   or refuses. The other histories and fates are checked in the model only.
EXTENDS Naturals, Sequences, TLC, Json

\* One queued commit through four decisions, each made by its own model: which files an earlier
\* run answers, which shard gets each of the others, what the shards ran, and what the merged
\* record holds. A step here takes the files, and the reading a part stands on, from the claims and
\* gaps the last model published. The world gives the rest: one queued commit, and no pushed record
\* under it. Every wrong policy is a join that loses or invents a file.
\* `contract` is the right one. The wrong ones:
\*   `place-recorded-files`: a test file the record has never seen is given to no shard.
\*   `forget-refused-shard`: the files of a shard that refused are not reported open.
\*   `forget-unrun-files`: the files of a shard that stopped early are not reported open.
\*   `record-assigned-files`: the record says a shard ran all it was given.
\*   `forget-left-to-main`: the files left to `main` are not reported open.
CONSTANT Policy
VARIABLES reuse, handoff, first, second, fold, queue

Reuse == INSTANCE QueueReuse WITH Policy <- "contract", state <- reuse
Handoff == INSTANCE QueueHandoff WITH Policy <- "contract", state <- handoff
FirstRun == INSTANCE QueueCarry WITH Policy <- "contract", Scenarios <- {"matched"}, state <- first
SecondRun == INSTANCE QueueCarry WITH Policy <- "contract", Scenarios <- {"matched"}, state <- second
Fold == INSTANCE ShardFold WITH Policy <- "contract", state <- fold

First == Handoff!First
Second == Handoff!Second

\* A gap is a question, whose first part is its subject.
Open(gapsLeft) == {question[1] : question \in gapsLeft}
Unrun(runGaps) == Open({question \in runGaps : question[3] = "run"})
AssignedTo(shard) == {claim.subject : claim \in {one \in Handoff!claims : one.outcome = shard}}
RanIn(runClaims) == {claim.subject : claim \in {one \in runClaims : one.outcome = "ran"}}
FoldedUnder(runClaims) == {claim.outcome : claim \in {one \in runClaims : one.question = "reading"}}

Init == /\ Reuse!Init /\ Handoff!Init /\ FirstRun!Init /\ SecondRun!Init /\ Fold!Init
        /\ queue = [phase |-> "new", died |-> {}, open |-> {}]

\* The world also decides which shards stop before they run what they took.
Ask == /\ Reuse!Ask
       /\ reuse'.ordinary = Reuse!CheckedOut
       /\ reuse'.left = Reuse!LeftOnCheckout(reuse'.scenario)
       /\ \E died \in SUBSET Handoff!Shards : queue' = [queue EXCEPT !.phase = "placing", !.died = died]
       /\ UNCHANGED <<handoff, first, second, fold>>

PlanReuse == Reuse!Plan /\ UNCHANGED <<handoff, first, second, fold, queue>>

\* Reuse to handoff: the files to place are the ones reuse left open, without those left to `main`.
\* A planner that missed the tested commit reused nothing, which is a scenario of the reuse here.
ToPlace == Open(Reuse!gaps) \ Reuse!LeftOpen
HandOn ==
  /\ Reuse!published
  /\ \E scenario \in Handoff!Scenarios \ {"planner-misses-ref"} :
       Handoff!PlanFrom(scenario, ToPlace,
                        IF Policy = "place-recorded-files" THEN ToPlace \ {"extra"} ELSE ToPlace)
  /\ UNCHANGED <<reuse, first, second, fold, queue>>

Take == Handoff!Consume /\ UNCHANGED <<reuse, first, second, fold, queue>>

\* Handoff to carry: a shard is asked about the files it was assigned. The files of a shard that
\* refused stay open, and so do the ones left to `main`, which no shard was given.
StartRuns ==
  /\ queue.phase = "placing"
  /\ Handoff!published
  /\ queue' = [queue EXCEPT !.phase = "running",
               !.open = (IF Policy = "forget-refused-shard" THEN {} ELSE Open(Handoff!gaps))
                          \cup (IF Policy = "forget-left-to-main" THEN {} ELSE Reuse!LeftOpen)]
  /\ UNCHANGED <<reuse, handoff, first, second, fold>>

Completed(shard) == IF shard \in queue.died THEN {} ELSE AssignedTo(shard)
Settled(run, shard) == AssignedTo(shard) = {} \/ run.phase = "answered"

\* The shards share nothing while they run, so one order stands for all.
RunFirst ==
  /\ queue.phase = "running" /\ ~Settled(first, First)
  /\ \/ FirstRun!Ask \/ FirstRun!AdmitFrom(AssignedTo(First))
     \/ FirstRun!PlaceFrom(AssignedTo(First), Completed(First))
     \/ FirstRun!Fold \/ FirstRun!UpdateBase \/ FirstRun!Select
  /\ UNCHANGED <<reuse, handoff, second, fold, queue>>
RunSecond ==
  /\ queue.phase = "running" /\ Settled(first, First) /\ ~Settled(second, Second)
  /\ \/ SecondRun!Ask \/ SecondRun!AdmitFrom(AssignedTo(Second))
     \/ SecondRun!PlaceFrom(AssignedTo(Second), Completed(Second))
     \/ SecondRun!Fold \/ SecondRun!UpdateBase \/ SecondRun!Select
  /\ UNCHANGED <<reuse, handoff, first, fold, queue>>

\* Carry to fold: a shard hands on a part for what it ran, under the reading its carry accepted.
\* One that ran nothing, or whose carry accepted no reading, hands on nothing, and with no part
\* at all there is no fold. No world here gives a shard two files.
PartOf(runClaims, shard) ==
  LET files == IF Policy = "record-assigned-files" THEN AssignedTo(shard) ELSE RanIn(runClaims)
  IN IF files = {} \/ FoldedUnder(runClaims) = {} THEN <<>>
     ELSE <<[commit |-> "same", read |-> CHOOSE read \in FoldedUnder(runClaims) : TRUE,
             base |-> "none", file |-> CHOOSE file \in files : TRUE]>>
\* The files a shard took and did not run stay open, and the rest go to the fold.
Land ==
  /\ queue.phase = "running" /\ Settled(first, First) /\ Settled(second, Second)
  /\ LET parts == PartOf(FirstRun!claims, First) \o PartOf(SecondRun!claims, Second)
     IN /\ queue' = [queue EXCEPT !.phase = IF parts = <<>> THEN "landed" ELSE "folding",
                     !.open = IF Policy = "forget-unrun-files" THEN @
                              ELSE @ \cup Unrun(FirstRun!gaps) \cup Unrun(SecondRun!gaps)]
        /\ IF parts = <<>> THEN UNCHANGED fold ELSE Fold!AskWith("same", parts)
  /\ UNCHANGED <<reuse, handoff, first, second>>
FoldParts ==
  /\ queue.phase = "folding"
  /\ Fold!Fold
  /\ queue' = [queue EXCEPT !.phase = "landed"]
  /\ UNCHANGED <<reuse, handoff, first, second>>

Next == Ask \/ PlanReuse \/ HandOn \/ Take \/ StartRuns \/ RunFirst \/ RunSecond \/ Land \/ FoldParts

\* The files each world leaves to the queue, and the shard that gets each, stated apart from what
\* the models decide.
Left ==
  CASE reuse.scenario = "historical-revert" -> [other |-> 1, extra |-> 2]
    [] reuse.scenario = "unrecorded-file" -> [extra |-> 1]
    [] reuse.scenario \in {"wrong-mainline", "superseded-head", "dirty-tree", "two-prs"} ->
         [other |-> 1]
    [] OTHER -> [file \in {} |-> 1]
\* The second shard alone may lack the reading or stand at another checkout.
Working == (IF handoff.scenario \in {"healthy", "consumer-misses-ref"} THEN {1, 2} ELSE {1}) \ queue.died

\* The whole chain is asked, about each test file on the merged tree, which run observed it. The
\* record says that a file ran, not that it passed, so the chain claims no more.
Question(file) == <<file, "merged tree", "observed by">>
Observed(file, run) == [subject |-> file, scope |-> "merged tree", question |-> "observed by", outcome |-> run]
Reused == {claim.subject : claim \in Reuse!claims}
Recorded == {claim.subject : claim \in {one \in Fold!claims :
               one.question = "observed" /\ one.subject # "held"}}
pending == queue.phase \notin {"new", "landed"}
published == queue.phase = "landed"
requested == {Question(question[1]) : question \in Reuse!requested}
readings ==
  {Observed(one.subject, "an earlier run") : one \in Reuse!readings} \cup
  (IF ~published THEN {} ELSE {Observed(file, "the queue") : file \in {one \in DOMAIN Left : Left[one] \in Working}})
\* Keeps: ../promises/a-run-speaks-only-for-what-it-reached.md
claims == IF ~published THEN {}
          ELSE {Observed(file, "an earlier run") : file \in Reused} \cup {Observed(file, "the queue") : file \in Recorded}
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF ~published THEN {} ELSE {Question(file) : file \in queue.open}

\* One checkout, three fates of its second shard.
Fate == CASE handoff.scenario = "healthy" /\ queue.died = {} -> "runs"
          [] handoff.scenario = "healthy" /\ queue.died = {Second} -> "stops"
          [] handoff.scenario = "consumer-misses-reading" /\ queue.died = {} -> "refuses"
          [] OTHER -> ""
Export ==
  IF ~published \/ reuse.scenario # "historical-revert" \/ Fate = "" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [second |-> Fate],
    answers |-> [
      reused |-> Reused,
      first |-> AssignedTo(First),
      second |-> AssignedTo(Second),
      recorded |-> Recorded,
      open |-> Open(gaps)]
  ]))
=============================================================
