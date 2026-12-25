------------------------------ MODULE OwnChange ------------------------------
\* Promises: ../selection.md
\* Part: `variance select` in a checkout whose record is older than the commit the branch left
\*   `main` at. TopUp is the next push of the same pull request; QueueReuse is the queue.
\* Question: which tests does this checkout run, which does it leave to `main`, and which did
\*   nothing change for?
\* If wrong: a pull request pays for the tests of commits that other people merged, or it
\*   leaves out a test that its own change can break.
\* Leaves out: a branch that never lags behind the record, which is SelectionHandover's; an
\*   install that cannot be compared, which runs every test; an import graph that is out of
\*   date; and an import that `main` did not change, that no run entered, and that a value
\*   `main` changed now turns on.
\* Held by: `readSuite` in `packages/cli/src/commands/select-command.ts`, through
\*   `own-change.tla.test.ts` beside it.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `charge-all`: everything since the record is taken for the pull request's change.
\*   `trust-recorded-reach`: the reach is the one recorded, so an import that `main` added
\*     since, and that leads to the pull request's change, is missed.
\*   `forget-install`: a package that the pull request updates is not taken for a change, so a
\*     test that `main` added, and that imports the package, is missed.
\*   `leave-unsaid`: a test is left to `main`, and the output does not count it.
\*   `leave-on-main`: `main` itself leaves tests to `main`, and nobody runs them.
CONSTANT Policy
VARIABLE state

\* `place` is who asks. `record` is where the record stands: at the commit the branch left, or
\* behind it. `setup` is who changed the file that the suite declares to run before each test.
Worlds == {world \in [place : {"branch", "main"}, record : {"at the base", "behind"},
                      setup : {"nobody", "branch", "main"}] :
             /\ world.setup = "branch" => world.place = "branch"
             /\ world.setup = "main" => world.record = "behind"}

\* What the files are named for: who changed them since the record. "bridge" is a file that
\* `main` changed so that it now imports "mine.ts". "package" is an installed package that the
\* pull request updates, and every file that imports it counts as changed.
ByBranch(world) ==
  IF world.place = "main" THEN {}
  ELSE {"mine.ts", "new.test", "package"} \cup (IF world.setup = "branch" THEN {"setup"} ELSE {})
ByMain(world) ==
  IF world.record = "at the base" THEN {}
  ELSE {"main.ts", "bridge.ts", "main-new.test", "bumped.test"}
         \cup (IF world.setup = "main" THEN {"setup"} ELSE {})
\* The change that the asking checkout answers for. `main` answers for all of its commits.
Own(world) == IF world.place = "main" THEN ByMain(world) ELSE ByBranch(world)

\* A test for each way to meet the two changes. "new" is one that the pull request adds, and
\* "main-new" and "bumped" ones that `main` added after the record. "bumped" imports the package.
Tests(world) == {"mine", "main", "both", "bridged", "clear", "main-new", "bumped"}
                  \cup (IF world.place = "branch" THEN {"new"} ELSE {})
\* What a test reads now, itself and the setup included.
Reads(test) ==
  {"setup"} \cup
  CASE test = "mine" -> {"mine.ts"}
    [] test = "main" -> {"main.ts"}
    [] test = "both" -> {"mine.ts", "main.ts"}
    [] test = "bridged" -> {"bridge.ts", "mine.ts"}
    [] test = "new" -> {"new.test"}
    [] test = "main-new" -> {"main-new.test"}
    [] test = "bumped" -> {"bumped.test", "package"}
    [] OTHER -> {"clear.ts"}
Recorded(test) == IF test = "bridged" THEN Reads(test) \ {"mine.ts"} ELSE Reads(test)
Meets(files, change) == files \cap change # {}

Init == state = [phase |-> "new"]
Ask == /\ state.phase = "new"
       /\ \E world \in Worlds: state' = [phase |-> "asked", world |-> world]

Select ==
  /\ state.phase = "asked"
  /\ LET world == state.world
         reach(test) == IF Policy = "trust-recorded-reach" /\ world.record = "behind"
                        THEN Recorded(test)
                        ELSE IF Policy = "forget-install" THEN Reads(test) \ {"package"}
                        ELSE Reads(test)
         change == CASE Policy = "charge-all" -> ByBranch(world) \cup ByMain(world)
                     [] Policy = "leave-on-main" -> ByBranch(world)
                     [] OTHER -> Own(world)
         run == {test \in Tests(world) : Meets(reach(test), change)}
         left == {test \in Tests(world) \ run : Meets(Reads(test), ByMain(world))}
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
Truth(test) == Meets(Reads(test), Own(state.world))
Moved(test) == Meets(Reads(test), ByBranch(state.world) \cup ByMain(state.world))
readings == {Concerns(test, IF Truth(test) THEN "yes" ELSE "no") : test \in asked}
              \cup {Answered(test, "this run") : test \in {t \in asked : Truth(t)}}
              \cup {Answered(test, "the record") : test \in {t \in asked : ~Moved(t)}}
\* Keeps: ../promises/a-pull-request-runs-its-own-tests.md
\* Keeps: ../promises/skip-only-on-evidence.md
claims ==
  IF ~published THEN {}
  ELSE {Concerns(test, IF test \in state.run THEN "yes" ELSE "no") : test \in asked}
         \cup {Answered(test, "this run") : test \in state.run}
         \cup {Answered(test, "the record") : test \in asked \ (state.run \cup state.left)}
\* Keeps: ../promises/the-main-branch-stays-green.md
\* Keeps: ../promises/nothing-lost-silently.md
gaps == IF published /\ Policy # "leave-unsaid" THEN {Unanswered(test) : test \in state.left} ELSE {}

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> state.world,
    answers |-> [run |-> state.run, left |-> state.left]]))
=============================================================================
