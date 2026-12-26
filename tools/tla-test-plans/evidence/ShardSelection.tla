------------------- MODULE ShardSelection -------------------
\* Promises: ../split-runs.md
\* Part: a split test run outside the merge queue. One job reads what the change selects and
\*   starts the shards. Each shard starts the runner twice, near the change and then the rest,
\*   and every start works out its own files. ShardFold comes after it, where records are folded.
\* Question: do the starts, each alone on its machine, take every selected file exactly once?
\* If wrong: a file falls between two shards, runs nowhere, and the build is green.
\* Leaves out: how many shards start, past two and three (`shards-command.test.ts`); a file whose
\*   record is incomplete (`select-leg.test.ts`); how far a test is from the change; whether a file
\*   that was taken ran; recorded parts missing or left by an earlier attempt (ShardFold); the
\*   queue's shards (QueueHandoff); Jest, which places through the same `shardOf` and refuses in a
\*   seam of its own; and Rstest, which divides the files itself.
\* Held by: `shardsOutput` and `selectSuite` in `cli` and `shardOf` in `sense`, played through the
\*   Playwright reporter and the Vitest sequencer by `shard-selection.tla.test.ts` in
\*   `playwright-test` and `cli`. A replay asks each start what it would take, and runs no tests.
EXTENDS Naturals, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `read-git-alone`: a shard works the change out from git, and selects every file if it cannot.
\*   `run-unhanded`: the same, but only a shard that was not given the plan's reading.
\*   `follow-latest`: a shard places by a newer record than the plan's.
\*   `read-own`: a second start places by the record the first one wrote.
\*   `count-alone`: a shard that finds no record splits by count while the others split by time.
\*   `time-alone`: a shard that finds a record splits by time while the others split by count.
\*   `whole-in-both`: when no record says which files are near, both starts of a shard run every file it holds.
\*   `place-starts-apart`: one shard splits each start's files alone; the others split them as one.
\*   `drop-unrecorded`: a file no record holds is given to nobody.
\*   `doubt-runs-all`: a change read against no record selects every file.
CONSTANT Policy
VARIABLE state

\* "far" and "ghost" are left for the second start. "fresh" is collected and in no record. The change
\* does not reach "idle". Only the record shows that it reaches "ghost", which loads the changed file
\* by a path it works out as it runs, so no import names it.
Selected == {"far", "fresh", "ghost", "mid", "near"}
Imported == Selected \ {"ghost"}
Collected == Selected \cup {"idle"}
Legs == {"near", "far"}

\* Shard 1 is healthy except where the scenario is about every shard. The
\* rest is what shard 2 meets. A shard run again later starts after the
\* mainline moved: base-received, or base-moved when it reads for itself.
\*   git-unread       git cannot read the change
\*   unhanded         no shard was given the plan's reading, and git cannot read the change here
\*   base-received    the mainline published a new record, and the shard was given the plan's
\*   base-moved       the same, and the shard was not given the plan's
\*   record-missing   the shard finds no record at all
\*   nothing-recorded no machine finds a record, the plan's included
\*   record-appeared  the plan and shard 1 find none, and the shard does
\*   record-landed    the shard was given the plan's record, and its first start landed one of its own
\*   record-landed-alone  the same, and the shard was not given the plan's
\*   record-read-alone  the shard was not given the plan's record, and read the same one for itself
Scenarios == {"healthy", "git-unread", "unhanded", "base-received", "base-moved", "record-missing",
              "nothing-recorded", "record-appeared", "record-landed", "record-landed-alone",
              "record-read-alone"}
Counts(scenario) == IF scenario = "healthy" THEN {2, 3} ELSE {2}

\* What the start can reach on its own machine.
Handed == state.scenario # "unhanded"
GitReads(shard) == shard = 1 \/ state.scenario \notin {"git-unread", "unhanded"}
PlanBook == IF state.scenario \in {"nothing-recorded", "record-appeared"} THEN "none" ELSE "plan"
Book(shard, leg) ==
  CASE shard = 1 -> PlanBook
    [] state.scenario = "record-landed" /\ leg = "far" -> IF Policy = "read-own" THEN "own" ELSE "plan"
    [] state.scenario = "record-landed-alone" /\ leg = "far" -> "own"
    [] state.scenario = "base-moved" -> "moved"
    [] state.scenario = "base-received" -> IF Policy = "follow-latest" THEN "moved" ELSE "plan"
    [] state.scenario = "record-missing" -> "none"
    [] state.scenario = "record-appeared" -> "plan"
    [] OTHER -> PlanBook

\* The files longest first, and what each weighs, by the record a start holds. "own" is what shard 2's
\* first start landed: the times of "near" and "fresh" alone.
Order(book) ==
  CASE book = "plan" -> <<"mid", "fresh", "ghost", "far", "near", "idle">>
    [] book = "moved" -> <<"near", "fresh", "ghost", "far", "mid", "idle">>
    [] book \in {"none", "own"} -> <<"far", "fresh", "ghost", "idle", "mid", "near">>
Weight(book, file) ==
  IF book = "none" THEN 1 ELSE
  IF book = "own" THEN IF file = "near" THEN 1 ELSE 6 ELSE
  CASE file = "mid" -> IF book = "plan" THEN 90 ELSE 1
    [] file = "near" -> IF book = "plan" THEN 1 ELSE 90
    [] file = "ghost" -> 6
    [] file = "fresh" -> 6 \* The median of the recorded ones: of four, the longer of the middle two.
    [] file = "far" -> 4
    [] file = "idle" -> 1

\* Each file in turn goes to the shard with the least to do, the first of them when several are level.
RECURSIVE Deal(_, _, _, _)
Deal(files, book, load, owner) ==
  IF files = <<>> THEN owner
  ELSE LET least == CHOOSE i \in DOMAIN load :
             \A j \in DOMAIN load : load[i] < load[j] \/ (load[i] = load[j] /\ i <= j)
       IN Deal(Tail(files), book, [load EXCEPT ![least] = @ + Weight(book, Head(files))],
               (Head(files) :> least) @@ owner)
Part(files, book, shard) ==
  LET kept(file) == file \in files
      owner == Deal(SelectSeq(Order(book), kept), book, [i \in 1..state.count |-> 0], <<>>)
  IN {file \in DOMAIN owner : owner[file] = shard}

\* The wrong shards that select every file, since they cannot read the change.
Unread(shard) ==
  ~GitReads(shard) /\ (Policy = "read-git-alone" \/ (~Handed /\ Policy = "run-unhanded"))
\* What the change selects: by the record, or by imports where there is none.
Chosen(shard) ==
  CASE Unread(shard) -> Collected
    [] PlanBook = "none" -> IF Policy = "doubt-runs-all" THEN Collected ELSE Imported
    [] OTHER -> Selected
\* Only a record says how near a test is to the change. Without one the first start runs every file
\* the shard holds, and leaves the second nothing.
Whole(shard) == PlanBook = "none" \/ Unread(shard)
Leg(files, leg, whole) ==
  IF whole THEN IF leg = "near" \/ Policy = "whole-in-both" THEN files ELSE {}
  ELSE files \cap (IF leg = "near" THEN {"fresh", "mid", "near"} ELSE {"far", "ghost", "idle"})

Refuses(shard, leg) ==
  \/ ~Handed /\ Policy \notin {"run-unhanded", "read-git-alone"}
  \/ Handed /\ Book(shard, leg) # PlanBook /\
       CASE Policy \in {"follow-latest", "read-own"} -> FALSE
         [] Policy = "count-alone" -> Book(shard, leg) # "none"
         [] Policy = "time-alone" -> PlanBook # "none"
         [] OTHER -> TRUE

Take(shard, leg) ==
  IF Refuses(shard, leg) THEN [result |-> "refused", files |-> {}]
  ELSE LET whole == Whole(shard)
           files == Chosen(shard)
                      \ (IF Policy = "drop-unrecorded" THEN {"fresh"} ELSE {})
           apart == /\ Policy = "place-starts-apart" /\ shard = 2
                    /\ state.scenario \in {"record-landed-alone", "record-read-alone"}
       IN [result |-> "takes",
           files |-> IF apart THEN Part(Leg(files, leg, whole), Book(shard, leg), shard)
                     ELSE Leg(Part(files, Book(shard, leg), shard), leg, whole)]

Init == state = [phase |-> "new"]
Plan ==
  /\ state.phase = "new"
  /\ \E scenario \in Scenarios : \E count \in Counts(scenario) :
       state' = [phase |-> "planned", scenario |-> scenario, count |-> count,
                 starts |-> [start \in (1..count) \X Legs |-> [result |-> "pending", files |-> {}]]]
\* A shard's two starts run in order. Shards run in any, and none reads what another wrote.
Start ==
  /\ state.phase = "planned"
  /\ \E start \in DOMAIN state.starts :
       /\ state.starts[start].result = "pending"
       /\ start[2] = "far" => state.starts[<<start[1], "near">>].result # "pending"
       /\ state' = [state EXCEPT !.starts[start] = Take(start[1], start[2])]
Next == Plan \/ Start

\* The one start each file belongs to, written out from the plan's record and the change. With no
\* record, "ghost" belongs to none: no import shows that the change reaches it.
ByTime(count) ==
  CASE count = 2 -> [mid |-> 1, ghost |-> 2, fresh |-> 2, far |-> 2, near |-> 2]
    [] count = 3 -> [mid |-> 1, ghost |-> 3, fresh |-> 2, far |-> 2, near |-> 3]
SecondLeg == {"far", "ghost"}
Placement ==
  IF state.scenario \in {"nothing-recorded", "record-appeared"}
  THEN [far |-> <<1, "near">>, fresh |-> <<2, "near">>, mid |-> <<1, "near">>, near |-> <<2, "near">>]
  ELSE [file \in {"far", "fresh", "ghost", "mid", "near"} |->
          <<ByTime(state.count)[file], IF file \in SecondLeg THEN "far" ELSE "near">>]

\* The starts that hold what the plan held. The others cannot know which files are theirs.
Supplied ==
  CASE state.scenario = "unhanded" -> {}
    [] state.scenario \in {"base-moved", "record-missing", "record-appeared"} -> {1} \X Legs
    [] state.scenario = "record-landed-alone" -> ((1..2) \X Legs) \ {<<2, "far">>}
    [] OTHER -> (1..state.count) \X Legs

\* Assignment is all this claims. A start that stops is red, and its files are gaps.
Question(file) == <<file, "the change", "which start runs it">>
Assigned(file, start) == [subject |-> file, scope |-> "the change", question |-> "which start runs it",
                          outcome |-> start]
published == state.phase = "planned" /\ \A start \in DOMAIN state.starts : state.starts[start].result # "pending"
pending == state.phase = "planned" /\ ~published
requested == IF state.phase = "new" THEN {} ELSE {Question(file) : file \in DOMAIN Placement}
readings == IF state.phase = "new" THEN {}
            ELSE {Assigned(file, Placement[file]) : file \in
                    {one \in DOMAIN Placement : Placement[one] \in Supplied}}
\* Keeps: ../promises/every-file-has-one-place.md
claims == IF ~published THEN {}
          ELSE UNION {{Assigned(file, start) : file \in state.starts[start].files} : start \in DOMAIN state.starts}
\* Keeps: ../promises/every-file-has-one-place.md
gaps == IF ~published THEN {}
        ELSE {Question(file) : file \in
                {one \in DOMAIN Placement : state.starts[Placement[one]].result = "refused"}}

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [scenario |-> state.scenario, count |-> state.count],
    answers |-> [shards |-> [shard \in 1..state.count |-> [
      near |-> state.starts[<<shard, "near">>].files,
      far |-> state.starts[<<shard, "far">>].files,
      stops |-> {leg \in Legs : state.starts[<<shard, leg>>].result = "refused"}]]]
  ]))
=============================================================
