------------------------------ MODULE OwnChange ------------------------------
\* Promises: ../selection.md
\* Part: `variance select` in a checkout whose record is older than the commit the branch left
\*   `main` at. StackedChange is a branch that left another pull request's; TopUp is the next
\*   push of the same pull request; QueueReuse is the queue.
\* Question: which tests does this checkout run, which does it leave to `main`, and which did
\*   nothing change for?
\* If wrong: a pull request pays for the tests of commits that other people merged, or it
\*   leaves out a test that its own change can break.
\* Leaves out: a branch that never lags behind the record (SelectionHandover); an install that
\*   cannot be compared, which runs every test; an import graph out of date; and a way into the
\*   change that `main` opened without a new import, use or call: a value that turns on a branch
\*   no run entered.
\* Held by: `readSuite` in `packages/cli/src/commands/select-command.ts`, through
\*   `own-change.tla.test.ts` beside it.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `charge-all`: everything since the record is taken for the pull request's change.
\*   `charge-whole-files`: what `main` changed in a file is taken for the pull request's change
\*     because the pull request changed another part of that file, or a file that it imports.
\*   `trust-recorded-reach`: the reach is the one recorded, so an import that `main` added
\*     since, and that leads to the pull request's change, is missed.
\*   `follow-new-imports-only`: an import that `main` added is followed, and its new use of a
\*     file that was imported before is not, so a change of what it now uses is missed.
\*   `forget-install`: a package that the pull request updates is not taken for a change, so a
\*     test that `main` added, and that imports the package, is missed.
\*   `own-from-record`: the pull request's change is read from the diff since the record, so a
\*     file it answers for that has its recorded text again is missed.
\*   `own-parts-from-record`: the same mistake inside a file that still differs from the record:
\*     the part that has its recorded text again is missed.
\*   `main-from-record`: everything between the record and `main` is taken for the commits of
\*     `main`, so an edit that the pull request undid is left to `main`.
\*   `leave-unsaid`: a test is left to `main`, and the output does not count it.
\*   `leave-on-main`: `main` itself leaves tests to `main`, and nobody runs them.
CONSTANT Policy
VARIABLE state

\* `place` is who asks: a pull request's branch, or `main` itself, a checkout of a commit of `main`
\* on no branch of its own. Git says which. The host that runs it, what started the run and what
\* the run generated into the checkout do not. `record` is where the record stands: at the commit
\* the branch left, behind it, or on the branch itself, which took newer commits of `main` in
\* afterwards. `setup` is who changed the file that the suite declares to run before each test.
\* "put back" is a setup that `main` changed and the branch returned to its recorded text.
Worlds == {world \in [place : {"branch", "main"},
                      record : {"at the base", "behind", "on the branch"},
                      setup : {"nobody", "branch", "main", "put back"}] :
             /\ world.place = "main" => /\ world.record # "on the branch"
                                       /\ world.setup \in {"nobody", "main"}
             /\ world.setup \in {"main", "put back"} => world.record # "at the base"}

\* What the files are named for: who changed them. "bridge" is a file that `main` changed, or
\* created where an import already led, so that a test now reaches "mine.ts" through it.
\* "package" is an installed package that the pull request updates, and every file that imports
\* it counts as changed. "same" is a file that differs from `main` and has its recorded text:
\* behind, `main` changed it and the branch put it back, and on the branch it was edited before
\* the record. "undone" is a file that the branch edited before the record and put back after
\* it, so it is as `main` has it and not as recorded. "half.ts" is one file in three parts: the
\* first went the way of "same", the branch edited the second, and `main` changed the third. So
\* the file differs from the record and its first part does not. "importer.ts" is a file that
\* `main` changed and that imported "mine.ts" before that too. "pair.ts" is one of two functions,
\* and the branch edited the second. "caller.ts" called the first, and `main` made it import and
\* call the second too. "later-call.ts" imported both, and `main` added the second call.
\* "local-call.ts" imported the second, and `main` made it call a function beside it that calls that.
\* "within.ts" is two functions: `main` made the first call the second, and the branch edited that.
ByBranch(world) ==
  IF world.place = "main" THEN {}
  ELSE {"mine.ts", "new.test", "package", "half.ts, edited", "pair.ts, second",
        "within.ts, second"}
         \cup (IF world.record = "at the base" THEN {} ELSE {"same.ts", "half.ts, put back"})
         \cup (IF world.record = "on the branch" THEN {"undone.ts"} ELSE {})
         \cup (IF world.setup \in {"branch", "put back"} THEN {"setup"} ELSE {})
ByMain(world) ==
  IF world.record = "at the base" THEN {}
  ELSE {"main.ts", "bridge.ts", "main-new.test", "bumped.test", "half.ts, main's", "importer.ts",
        "caller.ts", "later-call.ts", "local-call.ts", "within.ts, first"}
         \cup (IF world.record = "behind" THEN {"same.ts", "half.ts, put back"} ELSE {})
         \cup (IF world.setup \in {"main", "put back"} THEN {"setup"} ELSE {})
\* What somebody changed and whose text is the recorded one.
AsRecorded(world) ==
  IF world.place = "main" \/ world.record = "at the base" THEN {}
  ELSE {"same.ts", "half.ts, put back"} \cup (IF world.setup = "put back" THEN {"setup"} ELSE {})
SinceRecord(world) == (ByBranch(world) \cup ByMain(world)) \ AsRecorded(world)
\* The change that the asking checkout answers for. `main` answers for all of its commits.
Own(world) == IF world.place = "main" THEN ByMain(world) ELSE ByBranch(world)

\* A test for each way to meet the two changes. "new" is one that the pull request adds, and
\* "main-new" and "bumped" ones that `main` added after the record. "bumped" imports the package.
\* "beside" enters only what `main` changed of the file that both changed, and "importer" never
\* enters the file of the pull request that "importer.ts" imports.
Tests(world) == {"mine", "main", "both", "bridged", "clear", "same", "mixed", "half",
                 "undone", "main-new", "bumped", "beside", "importer", "called", "called-later",
                 "called-locally", "called-within"}
                  \cup (IF world.place = "branch" THEN {"new"} ELSE {})
\* What a test reads now, itself and the setup included.
Reads(test) ==
  {"setup"} \cup
  CASE test = "mine" -> {"mine.ts"}
    [] test = "main" -> {"main.ts"}
    [] test = "both" -> {"mine.ts", "main.ts"}
    [] test = "bridged" -> {"bridge.ts", "mine.ts"}
    [] test = "same" -> {"same.ts"}
    [] test = "mixed" -> {"same.ts", "main.ts"}
    [] test = "half" -> {"half.ts, put back", "main.ts"}
    [] test = "beside" -> {"half.ts, main's"}
    [] test = "importer" -> {"importer.ts"}
    [] test = "called" -> {"caller.ts", "pair.ts, second"}
    [] test = "called-later" -> {"later-call.ts", "pair.ts, second"}
    [] test = "called-locally" -> {"local-call.ts", "pair.ts, second"}
    [] test = "called-within" -> {"within.ts, first", "within.ts, second"}
    [] test = "undone" -> {"undone.ts"}
    [] test = "new" -> {"new.test"}
    [] test = "main-new" -> {"main-new.test"}
    [] test = "bumped" -> {"bumped.test", "package"}
    [] OTHER -> {"clear.ts"}
NewlyCalling == {"called", "called-later", "called-locally", "called-within"}
Recorded(test) ==
  CASE test = "bridged" -> Reads(test) \ {"mine.ts"}
    [] test \in NewlyCalling -> Reads(test) \ {"pair.ts, second", "within.ts, second"}
    [] OTHER -> Reads(test)
Meets(files, change) == files \cap change # {}
\* A test whose files all have their recorded text has its answer in the record.
Moved(test, world) == Meets(Reads(test), SinceRecord(world))

Init == state = [phase |-> "new"]
Ask == /\ state.phase = "new"
       /\ \E world \in Worlds: state' = [phase |-> "asked", world |-> world]

Select ==
  /\ state.phase = "asked"
  /\ LET world == state.world
         reach(test) == IF Policy = "trust-recorded-reach" /\ world.record # "at the base"
                        THEN Recorded(test)
                        ELSE IF Policy = "follow-new-imports-only" /\ world.record # "at the base"
                                /\ test \in NewlyCalling
                        THEN Recorded(test)
                        ELSE IF Policy = "forget-install" THEN Reads(test) \ {"package"}
                        ELSE Reads(test)
         change == CASE Policy = "charge-all" -> ByBranch(world) \cup ByMain(world)
                     [] Policy = "charge-whole-files" ->
                          Own(world) \cup {"half.ts, main's", "importer.ts"}
                     [] Policy = "leave-on-main" -> ByBranch(world)
                     [] Policy = "own-from-record" -> Own(world) \ AsRecorded(world)
                     [] Policy = "own-parts-from-record" -> Own(world) \ {"half.ts, put back"}
                     [] Policy = "main-from-record" -> Own(world) \ {"undone.ts"}
                     [] OTHER -> Own(world)
         run == {test \in Tests(world) : Moved(test, world) /\ Meets(reach(test), change)}
         left == {test \in Tests(world) \ run : Moved(test, world)}
     IN state' = [phase |-> "selected", world |-> world, run |-> run, left |-> left]

Next == Ask \/ Select

\* Two questions a test: does this checkout's own change concern it, and does a run answer for
\* it on this tree. A test that is run gets its answer. So does one that nothing changed for,
\* from the record. A test left to `main` has no answer yet, and that is a gap.
Concerns(test, outcome) ==
  [subject |-> test, scope |-> "own change", question |-> "concerned", outcome |-> outcome]
Answered(test, by) ==
  [subject |-> test, scope |-> "this tree", question |-> "answered by", outcome |-> by]
Unanswered(test) == <<test, "this tree", "answered by">>

pending == state.phase = "asked"
published == state.phase = "selected"
asked == IF pending \/ published THEN Tests(state.world) ELSE {}
requested == {<<test, "own change", "concerned">> : test \in asked}
               \cup {Unanswered(test) : test \in asked}
Truth(test) == Moved(test, state.world) /\ Meets(Reads(test), Own(state.world))
readings == {Concerns(test, IF Truth(test) THEN "yes" ELSE "no") : test \in asked}
              \cup {Answered(test, "this run") : test \in {t \in asked : Truth(t)}}
              \cup {Answered(test, "the record") : test \in {t \in asked : ~Moved(t, state.world)}}
\* Keeps: ../promises/a-pull-request-runs-its-own-tests.md
\* Keeps: ../promises/skip-only-on-evidence.md
claims ==
  IF ~published THEN {}
  ELSE {Concerns(test, IF test \in state.run THEN "yes" ELSE "no") : test \in asked}
         \cup {Answered(test, "this run") : test \in state.run}
         \cup {Answered(test, "the record") : test \in asked \ (state.run \cup state.left)}
\* Keeps: ../promises/the-main-branch-stays-green.md
\* Keeps: ../promises/nothing-lost-silently.md
gaps == IF ~published \/ Policy = "leave-unsaid" THEN {}
        ELSE {Unanswered(test) : test \in state.left}

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> state.world,
    answers |-> [run |-> state.run, left |-> state.left]]))
=============================================================================
