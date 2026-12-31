------------------------------ MODULE JobInputs ------------------------------
\* Promises: ../selection.md
\* Part: `variance job` records what a command read, and `variance select` leaves the command
\*   out of a later run by that record.
\* Question: does this change concern a command that also read files Git does not track, which
\*   an install wrote?
\* If wrong: a pull request that moves a package leaves out a check that reads the package, and
\*   the check fails on `main`.
\* Leaves out: a file outside the repository; an install changed by hand, or by a patch or a
\*   setting that the lockfile does not hold; an install outside `node_modules`, such as Yarn
\*   Plug'n'Play's; an install by Bun, whose lockfile nothing here reads; a nearer lockfile that
\*   the change adds; and a base that never ran the command.
\* Held by: `landJob` in `packages/sense/src/test-selection/job-record.ts` and `selectSuite` in
\*   `packages/cli/src/commands/select-command.ts`, through `job-inputs.tla.integration.test.ts` beside it.
EXTENDS Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `untracked-is-no-input`: a file Git does not track cannot change, so it is dropped.
\*   `root-lockfile`: every install is answered for by the lockfile at the root.
\*   `beside-only`: an install is answered for only by a lockfile beside it, so one that the
\*     root's lockfile wrote into a workspace is dropped.
\*   `first-lockfile`: of two lockfiles in one folder, only the first by name answers.
\*   `every-lockfile`: every lockfile in the repository answers for every install.
\*   `run-unlocked`: where Git tracks no lockfile, the command runs whatever changed.
CONSTANT Policy
VARIABLE state

\* `installed` is which install the command read a file of. "root" is `node_modules` at the root.
\* "workspace" is `app/node_modules` where only the root has a lockfile, "own" is the same where
\* `app` has one too, and "two" is the root's and that one. "by the command" is the root's, made
\* by the command itself before it read it. "two managers" is the root's with a second lockfile
\* beside the first: which one wrote it is not known. "unlocked" is the root's where Git tracks no lockfile.
\* `changed` is the one file that differs from the commit of the record.
Worlds == {world \in [installed : {"none", "root", "workspace", "own", "two", "by the command",
                                   "two managers", "unlocked"},
                      changed : {"nothing it read", "source", "root lockfile",
                                 "second root lockfile", "app lockfile"}] :
             /\ world.changed = "second root lockfile" => world.installed = "two managers"
             /\ world.installed = "workspace" => world.changed # "app lockfile"
             /\ world.installed = "unlocked" => world.changed \in {"nothing it read", "source"}}

Init == state = [phase |-> "new"]
Ask == /\ state.phase = "new"
       /\ \E world \in Worlds: state' = [phase |-> "asked", world |-> world]

\* The decision on trial: the lockfiles that the record holds as read. A command that installs
\* opens the lockfile itself, so no policy loses that one.
Beside(installed) ==
  CASE installed \in {"root", "by the command"} -> {"root lockfile"}
    [] installed = "two managers" -> {"root lockfile", "second root lockfile"}
    [] installed = "own" -> {"app lockfile"}
    [] installed = "two" -> {"root lockfile", "app lockfile"}
    [] OTHER -> {}
Held(installed) ==
  CASE installed \in {"none", "unlocked"} -> {}
    [] installed = "by the command" -> {"root lockfile"}
    [] Policy = "untracked-is-no-input" -> {}
    [] Policy = "root-lockfile" -> {"root lockfile"}
    [] Policy = "beside-only" -> Beside(installed)
    [] Policy = "first-lockfile" /\ installed = "two managers" -> {"root lockfile"}
    [] Policy = "every-lockfile" -> {"root lockfile", "second root lockfile", "app lockfile"}
    [] installed = "workspace" -> {"root lockfile"}
    [] OTHER -> Beside(installed)

Answer ==
  /\ state.phase = "asked"
  /\ LET world == state.world
     IN state' = [phase |-> "answered", world |-> world,
                  run |-> \/ world.changed \in {"source"} \cup Held(world.installed)
                          \/ Policy = "run-unlocked" /\ world.installed = "unlocked"]

Next == Ask \/ Answer

\* Does the record answer for the command on the changed tree? A command that is run has no
\* answer yet, and that is a gap.
Untouched(world) ==
  CASE world.changed = "nothing it read" -> TRUE
    [] world.changed = "source" -> FALSE
    [] world.changed = "root lockfile" -> world.installed \in {"none", "own"}
    [] world.changed = "second root lockfile" -> FALSE
    [] world.changed = "app lockfile" -> world.installed \in {"none", "root", "two managers", "by the command"}
Stands == [subject |-> "command", scope |-> "this tree", question |-> "answered by",
           outcome |-> "the record"]
Unanswered == <<"command", "this tree", "answered by">>

pending == state.phase = "asked"
published == state.phase = "answered"
requested == IF pending \/ published THEN {Unanswered} ELSE {}
readings == IF (pending \/ published) /\ Untouched(state.world) THEN {Stands} ELSE {}
\* Keeps: ../promises/skip-only-on-evidence.md
claims == IF published /\ ~state.run THEN {Stands} ELSE {}
\* Keeps: ../promises/every-run-has-a-reason.md
gaps == IF published /\ state.run THEN {Unanswered} ELSE {}

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> state.world,
    answers |-> [run |-> state.run]]))
=============================================================================
