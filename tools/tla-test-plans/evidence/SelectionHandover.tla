------------------- MODULE SelectionHandover -------------------
\* Promises: ../selection.md
\* Part: choosing tests for a change, which is `variance select` in CI and `yarn test:loop`
\*   here, before anything runs.
\* Question: the record of what each test ran and the import graph can both say which tests a
\*   change concerns, and each has holes. Which answers for each piece of the change, when does
\*   the other take over, and what becomes of a piece that neither can answer for?
\* Leaves out: a change that no import leads from (SelectionOutsideReach), package updates
\*   (SourceGraphSelection), a series of edits (SelectionLoop), and the time a test costs
\*   (BudgetAdmission), which only breaks a tie here between two that enter one region.
\* Held by: `selectSuite` in `packages/cli/src/commands/select-command.ts` and `budgetedSuite`
\*   in `select-budget.ts`, through `select-handover.tla.integration.test.ts` beside them. An
\*   old index is made by replacing the update that would have refreshed it.
EXTENDS Sequences, TLC, Json

\* `each-in-turn` is the right one: for each test the record where it holds both the test and the
\* file, else the imports, else the piece is named, in CI and in the edit loop alike. "local" is the edit loop, which sets a budget
\* and cuts the selection down; "gate" is CI, which sets none. Some wrong ones are explained where
\* they act. The others:
\*   `stale-by-line`: lines are looked up in a record made of an older text of the file.
\*   `unseen-always`: a test the record does not hold runs whatever the change is.
\*   `unseen-cleared`: a test the record does not hold is left out, though it imports the change.
\*   `partial-cleared`: a test that ran in part is cleared by what the part did not enter.
\*   `parts-are-no-record`: where every recorded test ran in part, the record is read as no record.
\*   `one-unread-for-all`: one commit git cannot read leaves every test to its imports.
\*   `unread-is-clear`: a test whose own commit git cannot read is left out, though it imports the change.
\*   `open-unnamed`: a piece nobody can answer for is not mentioned.
\*   `own-only`: locally only the file's own test runs, though it misses the changed code.
\*   `partial-left`: locally a test whose record is not whole is left to CI.
\*   `gate-cut`: CI cuts its selection down as the local loop does.
\*   `widen-covered`: locally everything selected runs, though the own test covers the change.
\*   `widen-to-each`: locally every test of a missed region runs, where one is enough.
\*   `left-unnamed`: the tests left to CI are not listed.
CONSTANT Policy
VARIABLE state

\* "shared" and "far" are two functions of one module, which the record measured, and "added" is
\* a function the change adds to it, which nothing calls yet. "unrecorded" is a file no run measured,
\* so only an import holds it: here a JSON file, and as well a CommonJS module that Node loaded past
\* the coverage transform, which a test runs all the same (#520). "unplaced" is a file neither source holds.
Pieces == {"shared", "far", "added", "unrecorded", "unplaced"}
\* The pair is an edited file together with a new one, which only its importer's own answer concerns.
Changes == {{piece} : piece \in Pieces} \cup {{"shared", "unrecorded"}, Pieces}
\* "own" is the module's own test. "wide" and "twin" are another package's, and "twin" is slower.
\* "loader" loads the module and calls nothing. "partial" loaded it and ran in part, so its record
\* is not whole. "unseen" imports it too, and no run has recorded it.
\* "importer" imports the data file. "idle" opens "unplaced" by a path it computes.
Files == {"own", "wide", "twin", "loader", "partial", "unseen", "importer", "idle"}
\* In "parts" the record holds the same tests, and none of them ran whole. In "apart" the record is
\* current, and "twin" and "partial" last ran at a commit git cannot read, so nothing says what
\* changed for those two since.
Worlds == [record : {"current", "stale", "none"}, index : {"current", "old"},
           place : {"gate", "local"}, change : Changes]
  \cup [record : {"parts", "apart"}, index : {"current", "old"}, place : {"gate"}, change : Changes]
\* Whether a record answers. One whose tests all ran in part still does.
Kept(world) == world.record # "none" /\ ~(world.record = "parts" /\ Policy = "parts-are-no-record")
               /\ ~(world.record = "apart" /\ Policy = "one-unread-for-all")

\* The pieces in a file a run measured. The record holds the file, so for every test it holds whole
\* at a commit git can read it alone answers: a region that no such test entered concerns none of
\* them, and the imports add nothing. The run measured the file and entered none of this region, and
\* a test can come to run it only through a change to other code, which is answered for itself. A test
\* the record does not hold, or holds at a commit git cannot read, is still answered by its imports.
Measured == {"shared", "far", "added"}
Regions(file) == CASE file = "own" -> {"top", "shared"}
                   [] file = "wide" -> {"top", "shared", "far"}
                   [] file = "twin" -> {"top", "far"}
                   [] file \in {"loader", "partial"} -> {"top"}
                   [] OTHER -> {}
\* The record of another text of the module cannot say which region a line is in.
Touched(world, piece) ==
  IF world.record = "stale" /\ Policy # "stale-by-line" THEN {"top", "shared", "far"}
  ELSE {piece}
ByRecord(world, piece) == {file \in Files : Regions(file) \cap Touched(world, piece) # {}}
\* A file with no row was never measured, so the record says nothing about who ran it, and the
\* import graph answers where the index holds the file. The old index was made before the data file
\* came, so the piece stays open and is named.
Held(world, piece) == piece \in Measured \/ (piece = "unrecorded" /\ world.index = "current")
ByImports(piece) == IF piece = "unrecorded" THEN {"importer"}
                    ELSE {"own", "wide", "twin", "loader", "partial", "unseen"}
\* The record says nothing of this test, so it neither calls it nor clears it: its imports answer.
Unseen == {"unseen"}
\* The tests whose imports answer beside a record that answers for the others.
Unread(world) == IF world.record = "apart" THEN {"twin", "partial"} ELSE {}
ToImports(world) == (IF Policy = "unseen-cleared" THEN {} ELSE Unseen)
                    \cup (IF Policy = "unread-is-clear" THEN {} ELSE Unread(world))

Found(tests) == [found |-> TRUE, tests |-> tests]
Open == [found |-> FALSE, tests |-> {}]
Answer(world, piece) ==
  IF Kept(world) /\ piece \in Measured
     \* The record has no region of a new function: it is read as a file that no run measured.
     /\ ~(Policy = "new-to-imports" /\ piece = "added")
  THEN Found((ByRecord(world, piece) \ Unread(world)) \cup
             (ByImports(piece) \cap ToImports(world)) \cup
             \* Both sources, always: a test the record cleared runs because it imports the file.
             (IF Policy = "always-both" THEN ByImports(piece) ELSE {}))
  \* No row in the record is read as a row that no test entered. A row with no test says no test the
  \* record holds ran the file; no row says only that no run measured it, and in #520 that skipped a
  \* test that ran it.
  ELSE IF Kept(world) /\ Policy = "no-row-is-nobody" THEN Found({})
  ELSE IF Held(world, piece) THEN Found(ByImports(piece))
  \* A file the old graph lacks is read as a file nobody imports.
  ELSE IF world.index = "old" /\ Policy = "old-graph-trusted" THEN Found({})
  ELSE Open

Opened(world, ends) == {piece \in world.change : ~ends[piece].found}
\* A piece nobody answers for runs nothing. The wrong plan runs everything for it.
Whole(world, ends) == Policy = "doubt-runs-all" /\ Opened(world, ends) # {}

Chosen(world, ends) == UNION {ends[piece].tests : piece \in world.change}
Unsure(world) == IF ~Kept(world) \/ Policy = "partial-cleared" THEN {}
                 ELSE (IF world.record = "parts" THEN Files \ Unseen ELSE {"partial"}) \cup (IF Policy = "unseen-always" THEN Unseen ELSE {})
\* Of the tests that enter the same missed region, one runs: the shorter.
One(files) == IF "wide" \in files THEN {"wide"} ELSE files
\* The changed files' own tests, then one that enters what they missed, then the test whose record is
\* not whole where it loaded a changed module, and the test the record does not hold where it imports
\* one: what else they enter is unknown, and they are near.
Guided(world, ends) ==
  LET near == Chosen(world, ends) \cap {"own", "importer"}
      changed == UNION {Touched(world, piece) : piece \in world.change \cap Measured}
      missed == changed \ UNION {Regions(file) : file \in near}
      enter == {file \in Chosen(world, ends) : Regions(file) \cap missed # {}}
      unread == (Chosen(world, ends) \cap Unseen) \cup
                (IF world.change \cap Measured = {} \/ Policy = "partial-left" THEN {} ELSE Unsure(world))
  IN CASE Policy = "own-only" -> near \cup unread
       [] Policy = "widen-covered" -> Chosen(world, ends) \cup unread
       [] Policy = "widen-to-each" -> near \cup enter \cup unread
       [] OTHER -> near \cup One(enter) \cup unread

Runs(world, ends) ==
  IF Whole(world, ends) THEN Files
  \* Own and near are read from the graph, so an old one leaves the selection uncut.
  ELSE IF Kept(world) /\ world.index = "current"
          /\ (world.place = "local" \/ Policy = "gate-cut")
       THEN Guided(world, ends)
  ELSE Chosen(world, ends) \cup Unsure(world)
Left(world, ends, runs) ==
  IF Policy = "left-unnamed" THEN {}
  ELSE (IF ~Kept(world) THEN Files ELSE Chosen(world, ends) \cup Unsure(world)) \ runs

Init == state = [phase |-> "start"]

Ask ==
  /\ state.phase = "start"
  /\ \E world \in Worlds:
       state' = [phase |-> "asked", world |-> world, ends |-> <<>>, whole |-> FALSE,
                 runs |-> {}, left |-> {}, named |-> {}]

Plan ==
  /\ state.phase = "asked"
  /\ LET world == state.world
         ends == [piece \in world.change |-> Answer(world, piece)]
         runs == Runs(world, ends)
     IN state' = [state EXCEPT !.phase = "planned", !.ends = ends, !.whole = Whole(world, ends),
          !.runs = runs, !.left = Left(world, ends, runs),
          !.named = IF Whole(world, ends) \/ Policy = "open-unnamed" THEN {} ELSE Opened(world, ends)]

Next == Ask \/ Plan

pending == state.phase = "asked"
published == state.phase = "planned"
Change == state.world.change
Record == state.world.record
Index == state.world.index
Gate == state.world.place = "gate"

\* Of every changed piece: which tests does it concern? Of the test whose record is not whole: may
\* the record clear it?
Question(subject) == <<subject, state.world, "concerns">>
Finding(subject, tests) ==
  [subject |-> subject, scope |-> state.world, question |-> "concerns", outcome |-> tests]
Doubted == CASE Record = "none" -> {} [] Record = "parts" -> Files \ {"unseen"} [] OTHER -> {"partial"}
requested == IF state.phase = "start" THEN {} ELSE {Question(subject) : subject \in Change \cup Doubted}

\* What the evidence supports, written out by world and apart from the operators the plan uses. It
\* is one answer to a piece: imports say what may reach a test, and the record what did, so where
\* the record is of this file and holds the test the imports have nothing to add. For a test it does
\* not hold, for a file it holds no row of where the index holds it, and for every test with no record,
\* the imports are the evidence.
Supports(piece) ==
  CASE piece = "shared" /\ Record \in {"current", "parts"} -> {{"own", "wide", "unseen"}}
    [] piece = "far" /\ Record \in {"current", "parts"} -> {{"wide", "twin", "unseen"}}
    [] piece = "added" /\ Record \in {"current", "parts"} -> {{"unseen"}}
    [] piece = "shared" /\ Record = "apart" -> {{"own", "wide", "twin", "partial", "unseen"}}
    [] piece = "far" /\ Record = "apart" -> {{"wide", "twin", "partial", "unseen"}}
    [] piece = "added" /\ Record = "apart" -> {{"twin", "partial", "unseen"}}
    [] piece \in {"shared", "far", "added"} /\ Record \in {"stale", "none"} ->
         {{"own", "wide", "twin", "loader", "partial", "unseen"}}
    [] piece = "unrecorded" /\ Index = "current" -> {{"importer"}}
    [] OTHER -> {}
readings == IF state.phase = "start" THEN {}
            ELSE UNION {{Finding(piece, tests) : tests \in Supports(piece)} : piece \in Change}

\* A piece ends answered, named, or in a run of everything. A test whose record is not whole ends
\* run or left by name, and to do neither is to say that no piece concerns it.
Spoken == state.runs \cup state.left
\* Keeps: ../promises/skip-only-on-evidence.md
claims ==
  IF ~published THEN {}
  ELSE {Finding(piece, state.ends[piece].tests) : piece \in {one \in Change : state.ends[one].found}}
       \cup {Finding(file, {}) : file \in Doubted \ Spoken}
\* Keeps: ../promises/nothing-lost-silently.md
gaps ==
  IF ~published THEN {}
  ELSE {Question(subject) : subject \in state.named \cup (Doubted \cap Spoken)
         \cup (IF state.whole THEN {piece \in Change : ~state.ends[piece].found} ELSE {})}

\* The contract holds the answers. These hold what is run on them, again by world.
Concerned == UNION UNION {Supports(piece) : piece \in Change}
\* In the local loop: the own test where it runs the changed code, one other where it does not, and
\* the two that load the module and whose record is not whole or not there.
Nearest(piece) ==
  CASE piece \in {"shared", "far", "added"} /\ Record = "stale" -> {"own", "wide", "partial", "unseen"}
    [] piece = "shared" -> {"own", "partial", "unseen"}
    [] piece = "far" -> {"wide", "partial", "unseen"}
    [] piece = "added" -> {"partial", "unseen"}
    [] piece = "unrecorded" -> {"importer"}
    [] OTHER -> {}
Owed == IF ~Gate /\ Record # "none" /\ Index = "current" THEN UNION {Nearest(piece) : piece \in Change}
        ELSE Concerned \cup Doubted
\* Keeps: ../promises/skip-only-on-evidence.md
\* Keeps: ../promises/the-best-signal-available.md
\* Keeps: ../promises/a-doubt-adds-no-tests.md
RunsEnough == published => Owed \subseteq state.runs
\* Keeps: ../promises/every-run-has-a-reason.md
\* Keeps: ../promises/the-best-signal-available.md
\* Keeps: ../promises/a-doubt-adds-no-tests.md
RunsNoMore == published => state.runs \subseteq Owed
\* What the budget cuts, and what the imports did not choose where there is no record, is left by
\* name. A piece nobody answers for is named.
\* Keeps: ../promises/nothing-lost-silently.md
LeavesByName == published =>
  /\ state.named = {piece \in Change : Supports(piece) = {}}
  /\ state.left = (IF Record = "none" THEN Files ELSE Concerned \cup Doubted) \ Owed

\* What is so, whatever the evidence holds: the tests that can fail by a piece. A test that ran in
\* part may enter in its other cases any function of the module it loads.
CanFail(piece) ==
  CASE piece = "shared" -> {"own", "wide", "partial", "unseen"}
    [] piece = "far" -> {"wide", "twin", "partial", "unseen"}
    [] piece = "added" -> {}
    [] piece = "unrecorded" -> {"importer"}
    [] piece = "unplaced" -> {"idle"}
\* None of them is lost without a word. It runs, or it is left by name, or the piece is named: a file
\* the evidence holds nowhere is the one limit, and there the tests are not known to be named.
\* Keeps: ../promises/nothing-lost-silently.md
NoneLost == published => \A piece \in Change : piece \in state.named \/ CanFail(piece) \subseteq Spoken

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> state.world,
    answers |-> [everything |-> state.whole, runs |-> state.runs, left |-> state.left, named |-> state.named]
  ]))
================================================================
