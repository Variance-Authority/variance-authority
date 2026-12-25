------------------- MODULE SelectionOutsideReach -------------------
\* Promises: ../selection.md
\* Part: choosing tests for a change that no import leads from to a test, in `variance select`:
\*   a setup file, a harness, the Node version, or an npm package that moved in the lockfile.
\* Question: which tests rest on such a piece, and what is said when nobody can tell?
\* Leaves out: who answers for ordinary code (SelectionHandover; one piece of it is here, to
\*   show that an answer to one piece never hides another's), and programs that a test starts,
\*   which selection does not follow.
\* Held by: `selectSuite` in `packages/cli/src/commands/select-command.ts`, through
\*   `select-reach.tla.integration.test.ts` beside it. The code does not yet name a file that
\*   nothing leads from (issue 2973), so the replay does not compare that. A package that only
\*   a runner config names, as a string, reaches no test here or in the code.
EXTENDS Sequences, TLC, Json

\* `each-to-its-files` is the right one. The wrong ones:
\*   `declared-as-code`: a declared setup file is read as code, and no test imports it.
\*   `declared-alone`: the declared file counts, and what it imports does not.
\*   `bump-stops-at-imports`: a package that only a declared setup imports concerns nobody.
\*   `direct-only`: a package that another package depends on concerns nobody.
\*   `recorded-as-code`: a setup file that a run recorded is read as code.
\*   `code-answers-for-all`: an answer for the code hides the other pieces of the change.
\*   `untraced-is-nobody`: a package that cannot be traced to files concerns nobody.
\*   `loose-is-nobody`: a file nobody can place is said to concern no test.
\*   `any-suites-before`: a file that another suite declares runs this suite too.
\*   `types-count`: a package imported only for its types runs the tests of its importer.
\*   `any-bump`: any package that moves runs everything.
\*   `recorded-for-all`: a setup recorded by one test runs every test.
\*   `local-doubt-runs-all`: the local loop runs everything when in doubt, as the gate does.
\*   `open-unnamed`: a piece nobody can answer for is not mentioned.
CONSTANT Policy
VARIABLE state

\* What this suite declares it rests on, what a declared setup imports, and what all suites rest on.
Declared == {"declared", "beneath", "everySuite"}
\* Another suite declares the first. Nobody declares the second. No import leads to either.
Loose == {"otherSuite", "undeclared"}
\* The package the code imports, one it depends on, the package of the declared setup, one that
\* it depends on, the package of the recorded setup, one imported for its types, one that nothing
\* imports, and one that only the runner config names, as a string.
Packages == {"bumped", "deep", "setupLib", "setupDeep", "givenLib", "typeLib", "idleLib", "wiredLib"}
\* "recorded" is the setup one test's run recorded as a precondition. "unreadable" is a lockfile that
\* does not parse.
Pieces == {"code", "recorded", "unreadable"} \cup Declared \cup Loose \cup Packages
Changes == {{piece} : piece \in Pieces}
  \cup {{"code", piece} : piece \in {"declared", "recorded", "undeclared", "bumped", "setupLib", "idleLib", "unreadable"}}
  \cup {{"recorded", "bumped"}, {"recorded", "unreadable"}, {"declared", "unreadable"}, {"declared", "bumped"},
        {"code", "recorded", "otherSuite", "undeclared", "deep", "givenLib", "typeLib", "idleLib"}}

\* "user" calls the changed function and "loader" only loads its module. "governed" ran under the
\* recorded setup. "shaper" imports the module that imports a type.
Files == {"user", "loader", "governed", "shaper"}
\* The gate asks nothing of an index where there is no record, so one index stands for both there.
Worlds == {world \in [record : {"current", "none"}, index : {"current", "old"}, place : {"gate", "local"}, change : Changes] :
  world.record = "current" \/ world.place = "local" \/ world.index = "current"}

Install == Packages \cup {"unreadable"}
\* An install is compared, and then its packages are traced to files on the graph of this checkout.
Untraced(world) ==
  LET moved == world.change \cap Install
  IN moved # {} /\ (moved = {"unreadable"} \/ world.index = "old")
\* The local loop has the imports alone where there is no record, or where the install stays untraced.
ImportsOnly(world) == world.place = "local" /\ (world.record = "none" \/ Untraced(world))

Found(tests) == [found |-> TRUE, tests |-> tests]
Open == [found |-> FALSE, tests |-> {}]
\* What a package's importers are: the packages that depend on it, and then the files.
Importer(piece) ==
  CASE piece = "bumped" -> "code"
    [] piece = "deep" /\ Policy # "direct-only" -> "code"
    [] piece = "setupLib" -> "declared"
    [] piece = "setupDeep" /\ Policy # "direct-only" -> "declared"
    [] piece = "givenLib" -> "recorded"
    [] piece = "typeLib" /\ Policy = "types-count" -> "shape"
    [] OTHER -> "none"
\* The file is changed whole, so what only loads it is concerned too.
Traced(piece) ==
  LET file == Importer(piece)
  IN CASE file = "code" -> {"user", "loader"}
       [] file = "declared" -> IF Policy = "bump-stops-at-imports" THEN {} ELSE Files
       [] file = "recorded" -> {"governed"}
       [] file = "shape" -> {"shaper"}
       [] OTHER -> {}

Answer(world, piece) ==
  CASE piece \in Declared ->
         \* A declared file is read as code, and no test imports it.
         IF Policy = "declared-as-code" \/ (Policy = "declared-alone" /\ piece = "beneath") THEN Found({})
         ELSE Found(Files)
    [] piece = "otherSuite" /\ Policy = "any-suites-before" -> Found(Files)
    [] world.record = "none" /\ world.place = "gate" -> Open
    [] piece \in Packages /\ Policy = "any-bump" -> Found(Files)
    [] piece \in Install /\ Untraced(world) ->
         IF Policy = "untraced-is-nobody" THEN Found({}) ELSE Open
    [] piece \in Install -> IF world.record = "none" THEN Open ELSE Found(Traced(piece))
    [] piece = "code" ->
         IF ImportsOnly(world) \/ world.change \cap {"bumped", "deep"} # {}
         THEN Found({"user", "loader"}) ELSE Found({"user"})
    [] piece = "recorded" /\ ~ImportsOnly(world) ->
         Found(CASE Policy = "recorded-as-code" -> {} [] Policy = "recorded-for-all" -> Files [] OTHER -> {"governed"})
    [] OTHER -> IF Policy = "loose-is-nobody" THEN Found({}) ELSE Open

\* The pieces a plan looks at: a wrong one stops where the code is answered.
Heard(world) == IF Policy = "code-answers-for-all" /\ "code" \in world.change THEN {"code"} ELSE world.change
Opened(world, ends) == {piece \in world.change : ~ends[piece].found}
\* At the gate a doubt runs everything. A file that a current graph holds and nobody imports is named instead.
Doubts(world, ends) ==
  /\ Opened(world, ends) # {}
  /\ \/ world.place = "gate" /\ (world.record = "none" \/ world.index = "old" \/ Untraced(world))
     \/ Policy = "local-doubt-runs-all"
Whole(world, ends) == Doubts(world, ends) \/ \E piece \in Heard(world) : ends[piece].tests = Files

Runs(world, ends) ==
  IF Whole(world, ends) THEN Files ELSE UNION {ends[piece].tests : piece \in Heard(world)}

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
          !.runs = runs,
          \* Without a record that answers, no test is known to be clear: what does not run is left.
          !.left = IF ImportsOnly(world) THEN Files \ runs ELSE {},
          !.named = IF Whole(world, ends) \/ Policy = "open-unnamed" THEN {} ELSE Opened(world, ends)]

Next == Ask \/ Plan

pending == state.phase = "asked"
published == state.phase = "planned"
Change == state.world.change
Record == state.world.record
Index == state.world.index
Gate == state.world.place = "gate"

\* Of every changed piece: which tests does it concern?
Question(piece) == <<piece, state.world, "concerns">>
Finding(piece, tests) == [subject |-> piece, scope |-> state.world, question |-> "concerns", outcome |-> tests]
requested == IF state.phase = "start" THEN {} ELSE {Question(piece) : piece \in Change}

\* What the evidence supports, written out by world and apart from the operators the plan uses. A
\* declaration needs no other evidence. An install needs both the graph of this checkout and a
\* record, and a lockfile that does not parse supports nothing.
Lost == Change \cap Install # {} /\ (Index = "old" \/ "unreadable" \in Change)
Joined == Record = "current" /\ ~Lost
Supports(piece) ==
  CASE piece \in {"declared", "beneath", "everySuite"} -> {Files}
    [] piece = "code" /\ Joined -> IF {"bumped", "deep"} \cap Change = {} THEN {{"user"}} ELSE {{"user", "loader"}}
    \* The gate runs everything here, by the lockfile. The record still answers for the code.
    [] piece = "code" /\ Record = "current" /\ Gate -> {{"user"}, {"user", "loader"}}
    [] piece = "code" /\ ~Gate -> {{"user", "loader"}}
    [] piece = "recorded" /\ Record = "current" /\ (Gate \/ ~Lost) -> {{"governed"}}
    [] piece \in {"bumped", "deep"} /\ Joined -> {{"user", "loader"}}
    [] piece \in {"setupLib", "setupDeep"} /\ Joined -> {Files}
    [] piece = "givenLib" /\ Joined -> {{"governed"}}
    [] piece \in {"typeLib", "idleLib", "wiredLib"} /\ Joined -> {{}}
    [] OTHER -> {}
readings == IF state.phase = "start" THEN {}
            ELSE UNION {{Finding(piece, tests) : tests \in Supports(piece)} : piece \in Change}

\* Keeps: ../promises/skip-only-on-evidence.md
claims ==
  IF ~published THEN {}
  ELSE {Finding(piece, state.ends[piece].tests) : piece \in {one \in Change : state.ends[one].found}}
\* Keeps: ../promises/nothing-lost-silently.md
gaps ==
  IF ~published THEN {}
  ELSE {Question(piece) : piece \in state.named
         \cup (IF state.whole THEN {one \in Change : ~state.ends[one].found} ELSE {})}

\* The contract holds the answers. These hold what is run on them, again by world.
Unanswered == {piece \in Change : Supports(piece) = {}}
Doubt == Gate /\ Unanswered # {} /\ (Record = "none" \/ Index = "old" \/ Lost)
Rested == Change \cap Declared # {} \/ (Change \cap {"setupLib", "setupDeep"} # {} /\ Joined)
Concerned == UNION UNION {Supports(piece) : piece \in Change}
Owed == IF Doubt \/ Rested THEN Files ELSE Concerned
\* Keeps: ../promises/skip-only-on-evidence.md
\* Keeps: ../promises/doubt-costs-what-the-place-can-pay.md
RunsEnough == published => Owed \subseteq state.runs
\* Keeps: ../promises/every-run-has-a-reason.md
\* Keeps: ../promises/doubt-costs-what-the-place-can-pay.md
RunsNoMore == published => state.runs \subseteq Owed
\* A piece nobody answers for is named, unless everything runs for it. Nothing is left at the gate.
\* Keeps: ../promises/nothing-lost-silently.md
LeavesByName == published =>
  /\ state.named = IF Doubt \/ Rested THEN {} ELSE Unanswered
  /\ state.left = IF Gate \/ Joined THEN {} ELSE Files \ Owed

\* What is so, whatever the evidence holds: the tests that can fail by a piece. "undeclared" is
\* loaded by a path that a test computes.
CanFail(piece) ==
  CASE piece = "code" -> {"user"}
    [] piece \in Declared \cup {"setupLib", "setupDeep", "wiredLib", "unreadable"} -> Files
    [] piece \in {"recorded", "givenLib"} -> {"governed"}
    [] piece \in {"bumped", "deep"} -> {"user", "loader"}
    [] piece = "undeclared" -> {"shaper"}
    [] OTHER -> {}
\* The one limit: nothing imports a package that a runner config names only as a string, such as its
\* environment, so a move of it reaches nothing until a declared file imports it.
Limit == {"wiredLib"}
\* No other test is lost without a word. It runs, or it is left by name, or the piece is named.
\* Keeps: ../promises/nothing-lost-silently.md
NoneLost == published => \A piece \in Change \ Limit :
  piece \in state.named \/ CanFail(piece) \subseteq state.runs \cup state.left

\* A file that the graph holds and nothing leads from is not named by the code: issue 2973. The
\* replay leaves out whether these are named, and compares what runs for them.
Unspoken == Loose \cup {"recorded"}
Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> state.world,
    answers |-> [everything |-> state.whole, runs |-> state.runs, left |-> state.left, named |-> state.named \ Unspoken]
  ]))
================================================================
