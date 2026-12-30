------------------------------ MODULE TopUp ------------------------------
\* Promises: ../record.md
\* Part: a pull request's second push in CI. The job takes the record its last push left,
\*   while `main` may have moved, and runs only what is left to run. ReviewActionSelection comes
\*   before it; TopUpLifecycle follows the record over three pushes.
\* Question: which rows of the last push's record still stand, which tests must run again, and
\*   which are left to `main`?
\* If wrong: a test the pull request breaks is skipped on a row that no longer holds, or every
\*   push runs all of the pull request's tests again.
\* Leaves out: split runs and what the job keeps (TopUpLifecycle), a developer's checkout
\*   (RecordMove), and a stack whose lower pull request moved (first push: StackedChange).
\* Held by: `takePushed` and `keepPushed` in `packages/cli/src/commands/carry-pushed.ts`,
\*   `suiteBase` in `suite-base.ts` and `selectSuite` in `select-command.ts`, through
\*   `carry-top-up.tla.test.ts` beside them. The replay always has `main` moved.
\*   A rebase, and a record refused whole because its commits are missing or it cannot be
\*   read, are the model's alone.
EXTENDS Sequences, TLC, Json

\* `retain-held` is the right one. The wrong ones:
\*   `drop-on-repin`: once `main` moves, the rows of the last push are dropped for `main`'s.
\*   `trust-missing`: a row is kept though its commit is not there to compare with, or the
\*     record measured by other rules.
\*   `keep-old-ancestor`: a row is kept though `main` already contains its commit.
\*   `drop-on-one-old-row`: one row that is too old drops all the others with it.
\*   `charge-the-mainline`: a test runs for what `main` changed in code that the pull request
\*     does not reach.
CONSTANT Policy

\* Each test is named for what changed the code it reads: the pull request's first edit, the
\* move of `main`, the new push, or nothing. "older" has a row from an earlier commit.
Tests == {"pull-request", "main-advance", "new-push", "older", "untouched"}
VARIABLES phase, main, previous, usable, origin, mode, rebased, overlap, baseOf, selected, left
world == <<previous, usable, origin, mode, rebased, overlap>>

(* S is the checked merge over M1. M2 changes another dependency. The next
   push adds one edit, and a rebase can undo the original PR edit. The
   prior push also holds an ancestor row, and leaves one file to main.
   Missing commits or probe mismatch refuse the carried suite as a whole.
   Overlapping, incompatible module cuts can make the folded record owe
   mainline tests even when their own stand has no changes. *)
Content(revision, test) ==
    CASE test = "pull-request" -> revision \in {"S", "D", "next"}
      [] test = "main-advance" -> revision \in {"M2", "D", "next", "rebased"}
      [] test = "new-push" -> revision \in {"next", "rebased"}
      [] OTHER -> revision \in {"M2", "D", "next", "rebased"}
NextHead == IF rebased THEN "rebased" ELSE "next"

Init == /\ phase = "last-push"
        /\ main = "M1"
        /\ previous \in SUBSET (Tests \ {"untouched"})
        /\ usable \in {"available", "missing-commit", "wrong-probes"}
        /\ origin \in {"S", "D"}
        /\ mode \in {"checkout", "last-push", "shallow-last-push"}
        /\ rebased \in BOOLEAN
        /\ overlap \in BOOLEAN
        /\ baseOf = [test \in Tests |-> "M1"]
        /\ selected = {}
        /\ left = {}

\* A new commit lands on `main`, with its own record.
Publish == /\ phase = "last-push"
           /\ phase' = "main-published"
           /\ main' = "M2"
           /\ UNCHANGED <<world, baseOf, selected, left>>

Eligible(test) == usable = "available" /\ test \in previous
Stand(test) == IF test = "older" THEN "M1" ELSE origin
OwnAllowed(test) ==
    main = "M1" \/ Stand(test) = "D" \/ (Stand(test) = "S" /\ mode = "last-push")
ObservedBase(test) == IF Eligible(test) /\ OwnAllowed(test) THEN Stand(test) ELSE main

\* The job decides, test by test, which commit its row stands on.
Carry == /\ phase \in {"last-push", "main-published"}
         /\ phase' = "carried"
         /\ baseOf' = [test \in Tests |->
            CASE Policy = "drop-on-repin" /\ main = "M2" /\ Stand(test) # "D" -> main
              [] Policy = "trust-missing" /\ test \in previous /\ OwnAllowed(test) -> Stand(test)
              [] Policy = "keep-old-ancestor" /\ Eligible(test) /\ mode = "last-push" -> Stand(test)
              [] Policy = "drop-on-one-old-row" /\ main = "M2" /\ "older" \in previous -> main
              [] OTHER -> ObservedBase(test)]
         /\ UNCHANGED <<main, world, selected, left>>

\* Tests to run because the joined record holds two versions of one module.
FoldOwed(bases) ==
    IF overlap /\ bases["main-advance"] = "S" /\ bases["untouched"] = "M2"
    THEN {"older", "untouched"} ELSE {}

\* The tests that the pull request's own change reaches: what differs between the head and the
\* `main` it holds. A rebase that undoes the first edit leaves only the new push.
Own == IF rebased THEN {"new-push"} ELSE {"pull-request", "new-push"}

Select == /\ phase = "carried"
          /\ phase' = "selected"
          /\ LET owed == {test \in Tests :
                    Content(baseOf[test], test) # Content(NextHead, test)} \cup FoldOwed(baseOf)
                 \* A test the record holds in part may read what the pull request edited, and
                 \* the record cannot say, so it runs here.
                 run == IF Policy = "charge-the-mainline" THEN owed
                        ELSE owed \cap (Own \cup FoldOwed(baseOf))
             IN selected' = run /\ left' = owed \ run
          /\ UNCHANGED <<main, world, baseOf>>

Next == Publish \/ Carry \/ Select

\* The commits in each commit's history. S merged the pull request over M1, D over M2.
History == [M1 |-> {"M1"}, M2 |-> {"M1", "M2"}, S |-> {"M1", "S"}, D |-> {"M1", "M2", "D"}]

\* The commit the prior push's row for a test stands on.
Row(test) == IF test = "older" THEN "M1" ELSE origin

\* The commit where this pull request last saw a test. The prior push's row counts when it can
\* be read and main has not moved past it. A commit that lacks main can be placed only from the
\* last push, with the history between them.
LastSeen(test) ==
    IF /\ usable = "available" /\ test \in previous
       /\ Row(test) = main \/ Row(test) \notin History[main]
       /\ main \in History[Row(test)] \/ mode = "last-push"
    THEN Row(test) ELSE main
\* With overlap, main-advance and main's own readers entered one module. While the record holds
\* it as S had it, beside main's M2, nobody can say which version older and untouched read.
Unversioned == IF overlap /\ main = "M2" /\ LastSeen("main-advance") = "S"
               THEN {"older", "untouched"} ELSE {}
\* The commits at which a test read what it reads at the head.
AsAtHead(test) ==
    CASE test = "pull-request" -> IF rebased THEN {"M1", "M2"} ELSE {"S", "D"}
      [] test = "new-push" -> {}
      [] OTHER -> {"M2", "D"}
\* The test was last seen at such a commit, and the record knows which version it read there.
Settled == {test \in Tests : LastSeen(test) \in AsAtHead(test)} \ Unversioned

\* Three questions a test: which commit its row stands on, which later pushes trust; whether
\* the head leaves it as it was, which lets this push skip it; and, where it does not, whether
\* the pull request's own change is, or may be, the reason. A test left to run, here or on `main`, is a gap.
Rows == Tests \X {"record"} \X {"last seen at"}
Same(tests) == tests \X {"this push"} \X {"as it was"}
Reasons == Tests \X {"pull request"} \X {"concerned"}
Finding(q, outcome) == [subject |-> q[1], scope |-> q[2], question |-> q[3], outcome |-> outcome]
Findings(seen, unmoved, own) ==
    {Finding(q, seen[q[1]]) : q \in Rows} \cup {Finding(q, "yes") : q \in Same(unmoved)}
      \cup {Finding(q, IF q[1] \in own THEN "yes" ELSE "no") : q \in Reasons}

pending == phase = "carried"
published == phase = "selected"
requested == IF pending \/ published THEN Rows \cup Same(Tests) \cup Reasons ELSE {}
readings == IF requested = {} THEN {} ELSE Findings([test \in Tests |-> LastSeen(test)], Settled, Own \cup Unversioned)
\* A test that is skipped is not judged further, so its reason is the one the change gives it.
Judged == (Own \ left) \cup selected
\* Keeps: ../promises/evidence-belongs-to-its-text.md
\* Keeps: ../promises/a-pull-request-runs-its-own-tests.md
claims == IF published THEN Findings(baseOf, Tests \ (selected \cup left), Judged) ELSE {}
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == IF published THEN Same(selected \cup left) ELSE {}

Replay ==
    /\ phase = "selected" /\ main = "M2"
    /\ origin = "S" /\ usable = "available" /\ ~rebased
    /\ previous = Tests \ {"untouched"}
    /\ mode = "last-push" \/ (mode = "shallow-last-push" /\ ~overlap)

ReplayKind ==
    CASE mode = "shallow-last-push" -> "shallow history"
      [] overlap -> "two versions of one module"
      [] OTHER -> "separate modules"

Export ==
    IF Replay
    THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
        [question |-> [cuts |-> ReplayKind],
         answers |-> [selected |-> selected, left |-> left, kept |-> {test \in Tests : baseOf[test] = "S"}]]))
    ELSE TRUE
=============================================================================
