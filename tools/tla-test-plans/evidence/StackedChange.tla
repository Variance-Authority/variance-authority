---------------------------- MODULE StackedChange ----------------------------
\* Promises: ../selection.md
\* Part: `variance select` for a pull request whose base is another pull request's branch. The
\*   newest record is the main branch's: no other branch's record is ever read.
\* Question: which tests does this pull request run, which does it leave to its base branch, and
\*   what does it say when it cannot tell the two apart?
\* If wrong: every pull request of a stack pays for all those below it, or it leaves out a test
\*   that its own change can break.
\* Leaves out: the parts of one file, installs, setup and a way in that no new call shows, which are
\*   OwnChange's; a test left unfinished by an earlier push, which runs; a base that became
\*   `main` when the parent merged; a parent that was rebased; and `main` merged straight into this
\*   branch while the parent lacks it, whose commits then count as this change's: more tests run.
\* Held by: `fork` in `packages/sense/native/src/mainline_fork.rs`, through
\*   `packages/cli/src/commands/stacked-change.tla.test.ts`.
EXTENDS Naturals, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `charge-the-stack`: this change is measured from `main`, so every parent's is part of it.
\*   `charge-the-grandparent`: only the nearest parent is told apart from this change.
\*   `trust-recorded-reach`: the reach is the one recorded, so an import that a parent added, and
\*     that leads to this change, is missed.
\*   `charge-older-runs-whole`: on a later push, a test that this pull request never ran is charged
\*     with everything since the record, so what the first push left to the base branch runs.
\*   `own-since-last-run`: on a later push, this change is only what came after the first one.
\*   `leave-unsaid`: a test is left to the base branch, and the output does not count it.
\*   `widen-unsaid`: the base branch was not fetched, the whole stack runs, and nobody is told.
\*   `nothing-is-mine`: the base branch was not fetched, and that is read as an empty change.
CONSTANT Policy
VARIABLE state

\* `parents` is how many pull requests stand between this one and `main`: with none, its base is
\* `main`. `main` is whether other commits landed there after the record and before the stack
\* left it. `base` is whether the checkout has the base branch. `push` is which push of this pull
\* request asks. Before a later one, the first push's run landed in this checkout's record, and
\* the push edits "later.ts" alone. "after the parent moved" is a later push for which the parent
\* edited "parent.ts" again, and this branch took that in.
Worlds == {world \in [parents : 0..2, main : {"as recorded", "moved"},
                      base : {"fetched", "not fetched"},
                      push : {"first", "again", "after the parent moved"}] :
             /\ world.parents = 0 => /\ world.base = "fetched"
                                     /\ world.push # "after the parent moved"
             /\ world.parents = 2 => world.push = "first"}

\* What the files are named for: who changed them. "bridge.ts" is a file in which the nearest
\* parent added an import of "mine.ts".
Pushed(world) == IF world.push = "first" THEN {} ELSE {"later.ts"}
Mine(world) == {"mine.ts"} \cup Pushed(world)
Parent(world) == IF world.parents > 0 THEN {"parent.ts", "bridge.ts", "parent-new.test"} ELSE {}
Grand(world) == IF world.parents > 1 THEN {"grand.ts"} ELSE {}
Main(world) == IF world.main = "moved" THEN {"main.ts"} ELSE {}
Stack(world) == Mine(world) \cup Parent(world) \cup Grand(world)
SinceRecord(world) == Stack(world) \cup Main(world)
SinceFirstPush(world) ==
  Pushed(world) \cup (IF world.push = "after the parent moved" THEN {"parent.ts"} ELSE {})

Tests(world) == {"mine", "parent", "grand", "main", "both", "bridged", "later", "clear"}
                  \cup (IF world.parents > 0 THEN {"parent-new"} ELSE {})
Recorded(test) ==
  CASE test = "mine" -> {"mine.ts"}
    [] test = "parent" -> {"parent.ts"}
    [] test = "grand" -> {"grand.ts"}
    [] test = "main" -> {"main.ts"}
    [] test = "both" -> {"mine.ts", "parent.ts"}
    [] test = "bridged" -> {"bridge.ts"}
    [] test = "parent-new" -> {"parent-new.test"}
    [] test = "later" -> {"later.ts"}
    [] OTHER -> {"clear.ts"}
\* What a test reads now.
Reads(test, world) ==
  Recorded(test) \cup (IF test = "bridged" /\ world.parents > 0 THEN {"mine.ts"} ELSE {})
Meets(files, change) == files \cap change # {}

\* What the first push ran. A later push has these runs, and `main`'s for the rest.
RanFirst(world) ==
  CASE world.push = "first" -> {}
    [] world.base = "not fetched" -> {"mine", "both", "bridged", "parent", "parent-new"}
    [] world.parents = 0 -> {"mine", "both"}
    [] OTHER -> {"mine", "both", "bridged"}

Init == state = [phase |-> "new"]
Ask == /\ state.phase = "new"
       /\ \E world \in Worlds: state' = [phase |-> "asked", world |-> world]

Select ==
  /\ state.phase = "asked"
  /\ LET world == state.world
         reach(test) == IF Policy = "trust-recorded-reach" THEN Recorded(test)
                        ELSE Reads(test, world)
         change == CASE Policy = "charge-the-stack" -> Stack(world)
                     [] Policy = "charge-the-grandparent" -> Mine(world) \cup Grand(world)
                     [] Policy = "nothing-is-mine" /\ world.base = "not fetched" -> {}
                     [] world.base = "not fetched" -> Stack(world)
                     [] Policy = "own-since-last-run" /\ world.push # "first" -> Pushed(world)
                     [] OTHER -> Mine(world)
         since(test) == IF test \in RanFirst(world) THEN SinceFirstPush(world)
                        ELSE SinceRecord(world)
         whole(test) == /\ Policy = "charge-older-runs-whole"
                        /\ world.push # "first"
                        /\ test \notin RanFirst(world)
         moved == {test \in Tests(world) : Meets(reach(test), since(test))}
         run == {test \in moved : whole(test) \/ Meets(reach(test), change)}
     IN state' = [phase |-> "selected", world |-> world, run |-> run,
                  left |-> IF Policy = "leave-unsaid" THEN {} ELSE moved \ run,
                  told |-> world.base = "not fetched" /\ Policy # "widen-unsaid"]

Next == Ask \/ Select

\* Two questions a test: does this pull request's own change concern it, and does a run answer
\* for it on this tree. A checkout without the base branch cannot answer the first for a test
\* that the stack concerns: the test runs, and the output says that its change was not told apart.
Concerns(test, outcome) ==
  [subject |-> test, scope |-> "own change", question |-> "concerned", outcome |-> outcome]
Answered(test, by) ==
  [subject |-> test, scope |-> "this tree", question |-> "answered by", outcome |-> by]
Unanswered(test) == <<test, "this tree", "answered by">>
Untold(test) == <<test, "own change", "concerned">>

pending == state.phase = "asked"
published == state.phase = "selected"
asked == IF pending \/ published THEN Tests(state.world) ELSE {}
requested == {Untold(test) : test \in asked} \cup {Unanswered(test) : test \in asked}

\* The right answer, by world: what a run has to answer for, what the checkout cannot tell, and
\* what nothing changed for.
Due(world) ==
  CASE world.push = "again" -> {"later"}
    [] world.push = "after the parent moved" ->
         {"later", "both"} \cup (IF world.base = "not fetched" THEN {"parent"} ELSE {})
    [] world.base = "not fetched" /\ world.parents = 1 ->
         {"mine", "both", "bridged", "parent", "parent-new"}
    [] world.base = "not fetched" -> {"mine", "both", "bridged", "parent", "parent-new", "grand"}
    [] world.parents = 0 -> {"mine", "both"}
    [] OTHER -> {"mine", "both", "bridged"}
Dim(world) == IF world.base = "not fetched" THEN Due(world) ELSE {}
Still(world) ==
  {"clear"} \cup (IF world.main = "moved" THEN {} ELSE {"main"})
            \cup (IF world.parents = 0 THEN {"parent", "bridged"} ELSE {})
            \cup (IF world.parents < 2 THEN {"grand"} ELSE {})
            \cup (CASE world.push = "first" -> {"later"}
                    [] world.push = "again" -> {"mine", "bridged", "both"}
                    [] OTHER -> {"mine", "bridged"})
            \cup (CASE world.push = "first" \/ world.base = "fetched" -> {}
                    [] world.push = "again" -> {"parent", "parent-new"}
                    [] OTHER -> {"parent-new"})
readings == {Concerns(test, IF test \in Due(state.world) THEN "yes" ELSE "no") :
               test \in {t \in asked : t \notin Dim(state.world)}}
              \cup {Answered(test, "this run") : test \in {t \in asked : t \in Due(state.world)}}
              \cup {Answered(test, "the record") : test \in {t \in asked : t \in Still(state.world)}}
\* Keeps: ../promises/a-pull-request-runs-its-own-tests.md
\* Keeps: ../promises/skip-only-on-evidence.md
claims ==
  IF ~published THEN {}
  ELSE {Concerns(test, IF test \in state.run THEN "yes" ELSE "no") :
          test \in IF state.world.base = "not fetched" THEN asked \ state.run ELSE asked}
         \cup {Answered(test, "this run") : test \in state.run}
         \cup {Answered(test, "the record") : test \in asked \ (state.run \cup state.left)}
\* Keeps: ../promises/the-main-branch-stays-green.md
\* Keeps: ../promises/nothing-lost-silently.md
gaps == IF ~published THEN {}
        ELSE {Unanswered(test) : test \in state.left}
               \cup (IF state.told THEN {Untold(test) : test \in state.run} ELSE {})

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> state.world,
    answers |-> [run |-> state.run, left |-> state.left, told |-> state.told]]))
=============================================================================
