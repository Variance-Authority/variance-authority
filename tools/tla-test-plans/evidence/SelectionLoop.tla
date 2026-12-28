------------------------- MODULE SelectionLoop -------------------------
\* Promises: ../selection.md
\* Part: the local loop, `variance select` run after run, while a developer edits, undoes,
\*   commits, stops a run, switches branch and pulls. A run leaves evidence that the next one
\*   skips tests on, and this follows how that evidence moves.
\* Question: does each test's last run still speak for the text that is in the tree now?
\* Leaves out: which source answers for one change (SelectionHandover), moves of the record onto a
\*   newer mainline (RecordMove), and the reasons a pass over an edit never answers for: a `before`
\*   file, a declared fixture, an added file. `select-local.integration.test.ts` holds those.
\* Held by: `selectSuite` in `packages/cli/src/commands/select-command.ts`, through
\*   `select-loop.tla.integration.test.ts` beside it, in a real checkout. Histories of up to two
\*   steps of the developer are replayed, and some of three.
EXTENDS Naturals, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones, but for those explained where they act:
\*   `forgets-red`: a test that failed is taken as passed once it has run.
\*   `credits-unfinished`: a test that a stopped run did not finish is taken as passed.
\*   `commit-is-a-run`, `switch-is-a-run`, `pull-is-a-run`: that step alone clears the tests.
\*   `compares-to-head`: the tree is compared with its commit, not with what a test ran over.
\*   `charges-the-file`: an edit runs every test of the file, not of the function edited.
\*   `one-record`: a run over an edit is written over what the test did at its commit.
\*   `edit-is-the-commit`: a run over an edit is taken for a run of the commit under it.
\*   `undo-forgives-red`: a failure over an edit is asked about only while git names the test.
\*   `pass-holds-for-any-text`: a pass over an edit is not compared with the tree.
\*   `pass-hides-red`: a pass over an edit answers for a failure at a commit.
\*   `edit-outlives-commit`: a run at a commit leaves what the test did over an edit before it.
CONSTANTS Policy, Depth
VARIABLES tree, mine, on, pulled, last, clean, lost, gone, commits, edits, landed, phase, history
vars == <<tree, mine, on, pulled, last, clean, lost, gone, commits, edits, landed, phase, history>>

\* "code" is a file the record measures. "data" is one it cannot, such as JSON, and is compared whole.
Pieces == {"code", "data"}
\* "spare" enters another function of the edited code file, so no step here concerns it.
Rests == [coder |-> {"code"}, spare |-> {}, feeder |-> {"data"}, both |-> {"code", "data"}]
Loads == [Rests EXCEPT !.spare = {"code"}]
Tests == DOMAIN Rests
\* A stopped run finishes the early ones, and leaves one unfinished: cut short, or never started
\* and named by the runner all the same, as Vitest does. It never starts the rest and does not name
\* them, as Jest does not, so what an earlier run left of them still speaks.
Early == {"coder"}
Cut == {"both"}

First == [code |-> "first", data |-> "first"]
\* The mainline has one commit that this branch lacks, and it changes the data.
Theirs == [code |-> "first", data |-> "second"]
Committed == IF on = "mine" THEN mine ELSE Theirs
Clean == tree = Committed
\* A test fails on a broken text that it rests on, and on nothing else.
Passes(test) == \A piece \in Rests[test] : tree[piece] # "broken"

\* What truly happened, whatever the policy: `last` is each test's last run and `clean` its last run
\* at a commit, each with the texts it ran over. `lost` are the passes over an edit that a later run
\* over another edit could not carry, since the code they entered had moved: that costs runs. `gone`
\* are the runs at a commit that a later run at another commit could not carry, for the same reason.
\* What the policy remembers: `commits`, which git's diff is compared with, and `edits`, the last run
\* of a test over uncommitted edits. `landed` is what the last run's commit held. The right policy
\* never asks it: it is here so that the histories which differ in it are all replayed.
Ran == [passed |-> TRUE, over |-> First, unseen |-> FALSE]
None == [kind |-> "none", over |-> First, unseen |-> FALSE]
Init ==
  /\ tree = First /\ mine = First /\ on = "mine" /\ pulled = FALSE
  /\ last = [test \in Tests |-> Ran] /\ clean = last /\ lost = {} /\ gone = {}
  /\ commits = last /\ edits = [test \in Tests |-> None] /\ landed = First
  /\ phase = "start" /\ history = <<>>
\* The first run of all four tests is over, at a commit, and it passed.
Begin ==
  /\ phase = "start"
  /\ phase' = "working"
  /\ UNCHANGED <<tree, mine, on, pulled, last, clean, lost, gone, commits, edits, landed, history>>

\* Whether the next run selects the test. Git names it by what changed since its run at a commit, a
\* failure over an edit adds it, and a pass over an edit takes it away.
Selected(test) ==
  LET rests == IF Policy = "charges-the-file" THEN Loads[test] ELSE Rests[test]
      base == IF Policy = "compares-to-head" THEN Committed ELSE commits[test].over
      moved == \E piece \in rests : base[piece] # tree[piece]
      red == edits[test].kind = "failed"
      holds == /\ edits[test].kind = "passed"
               /\ Policy = "pass-holds-for-any-text" \/ \A piece \in rests : edits[test].over[piece] = tree[piece]
               /\ Policy = "pass-holds-for-any-text" \/ ~("data" \in rests /\ edits[test].unseen)
  IN CASE Policy = "undo-forgives-red" -> ~commits[test].passed \/ (moved /\ ~holds)
       [] Policy = "pass-hides-red" -> red \/ ((moved \/ ~commits[test].passed) /\ ~holds)
       [] OTHER -> red \/ ~commits[test].passed \/ (moved /\ ~holds)
Runs == {test \in Tests : Selected(test)}

Working == phase = "working" /\ TLCGet("level") < Depth
Did(step) == history' = Append(history, step)
\* A policy that takes the text that a step brought for text that was run.
Taken == [test \in Tests |-> [commits[test] EXCEPT !.over = tree']]
Evidence == <<last, clean, lost, gone, edits, landed>>

Edit(piece, text) ==
  /\ Working /\ on = "mine" /\ text # tree[piece] /\ text # Committed[piece]
  /\ tree' = [tree EXCEPT ![piece] = text]
  /\ Did(<<"edit", piece, text>>)
  /\ UNCHANGED <<mine, on, pulled, commits, Evidence, phase>>
Undo(piece) ==
  /\ Working /\ tree[piece] # Committed[piece]
  /\ tree' = [tree EXCEPT ![piece] = Committed[piece]]
  /\ Did(<<"undo", piece>>)
  /\ UNCHANGED <<mine, on, pulled, commits, Evidence, phase>>
Commit ==
  /\ Working /\ ~Clean
  /\ mine' = tree /\ tree' = tree
  /\ Did(<<"commit">>)
  /\ commits' = IF Policy = "commit-is-a-run" THEN Taken ELSE commits
  /\ UNCHANGED <<on, pulled, Evidence, phase>>
Switch ==
  /\ Working /\ Clean
  /\ on' = IF on = "mine" THEN "theirs" ELSE "mine"
  /\ tree' = IF on = "mine" THEN Theirs ELSE mine
  /\ Did(<<"switch">>)
  /\ commits' = IF Policy = "switch-is-a-run" THEN Taken ELSE commits
  /\ UNCHANGED <<mine, pulled, Evidence, phase>>
\* A pull that would conflict is no step here.
Pull ==
  /\ Working /\ Clean /\ on = "mine" /\ ~pulled /\ mine.data = "first"
  /\ pulled' = TRUE
  /\ mine' = [mine EXCEPT !.data = Theirs.data]
  /\ tree' = mine'
  /\ Did(<<"pull">>)
  /\ commits' = IF Policy = "pull-is-a-run" THEN Taken ELSE commits
  /\ UNCHANGED <<on, Evidence, phase>>

Select ==
  /\ Working
  /\ phase' = "selected"
  /\ UNCHANGED <<tree, mine, on, pulled, commits, Evidence, history>>

\* What a run of `done`, with `cut` left unfinished, truly leaves. It is a run of the commit when
\* every file it loaded is the commit's, whatever else is edited.
Happened(done, cut) ==
  LET atCommit == \A test \in done \cup cut : \A piece \in Loads[test] : tree[piece] = Committed[piece]
      After(was) == [test \in Tests |-> CASE test \in done -> [passed |-> Passes(test), over |-> tree, unseen |-> tree.data # Committed.data]
                       [] test \in cut -> [was[test] EXCEPT !.passed = FALSE] [] OTHER -> was[test]]
  IN /\ last' = After(last)
     /\ clean' = IF atCommit THEN After(clean) ELSE clean
     /\ lost' = (lost \ (done \cup cut)) \cup
          IF atCommit THEN {} ELSE {test \in {"coder", "both"} \ (done \cup cut) :
            last[test].passed /\ last[test] # clean[test] /\ last[test].over.code # tree.code}
     /\ gone' = IF ~atCommit THEN gone
          ELSE (gone \ (done \cup cut)) \cup {test \in {"coder", "both"} \ (done \cup cut) : clean[test].over.code # tree.code}

\* What the policy writes of the same run.
Lands(done, cut) ==
  LET named == done \cup cut
      dirty == \E test \in named : \E piece \in Loads[test] : tree[piece] # Committed[piece]
      Green(test) == \/ test \in done /\ (Passes(test) \/ Policy = "forgets-red")
                     \/ test \in cut /\ Policy = "credits-unfinished"
      \* A record holds one text of a file it measures: a test left out has no whole run over another.
      Kept(test, texts) == IF "code" \in Rests[test] /\ commits[test].over.code # texts.code
                           THEN [commits[test] EXCEPT !.passed = FALSE] ELSE commits[test]
      At(texts) == [test \in Tests |-> IF test \in named THEN [passed |-> Green(test), over |-> texts, unseen |-> FALSE] ELSE Kept(test, texts)]
      Moved(test) == edits[test].kind = "passed" /\ "code" \in Rests[test] /\ edits[test].over.code # tree.code
      Over == [test \in Tests |-> CASE test \in named -> [kind |-> IF Green(test) THEN "passed" ELSE "failed", over |-> tree, unseen |-> tree.data # Committed.data]
                 [] Moved(test) -> None [] OTHER -> edits[test]]
      Without == [test \in Tests |-> IF test \in named THEN None ELSE edits[test]]
  IN CASE Policy = "one-record" -> commits' = At(tree) /\ edits' = edits
       [] Policy = "edit-is-the-commit" -> commits' = At(Committed) /\ edits' = edits
       [] dirty -> commits' = commits /\ edits' = Over
       [] OTHER -> commits' = At(tree) /\ edits' = IF Policy = "edit-outlives-commit" THEN edits ELSE Without

Run(kind) ==
  /\ phase = "selected"
  /\ Runs # {}
  /\ kind = "stop" => Runs \cap (Early \cup Cut) # {}
  /\ LET done == IF kind = "stop" THEN Runs \cap Early ELSE Runs
         cut == IF kind = "stop" THEN Runs \cap Cut ELSE {}
     IN Happened(done, cut) /\ Lands(done, cut)
  /\ phase' = "working"
  /\ landed' = Committed
  /\ Did(<<kind>>)
  /\ UNCHANGED <<tree, mine, on, pulled>>

Next ==
  \/ Begin
  \/ \E piece \in Pieces : Undo(piece) \/ \E text \in {"first", "second", "broken"} : Edit(piece, text)
  \/ Commit \/ Switch \/ Pull \/ Select \/ Run("run") \/ Run("stop")

\* One history stands for all that lead to the same place. The search is breadth first, so it is a shortest one.
Place == <<tree, mine, on, pulled, last, clean, lost, gone, commits, edits, landed, phase>>

pending == phase = "working"
published == phase = "selected"
\* Of every test: does a run of it still speak for it?
Question(test) == <<test, "next run", "stands">>
Finding(test) == [subject |-> test, scope |-> "next run", question |-> "stands", outcome |-> TRUE]
requested == IF phase = "start" THEN {} ELSE {Question(test) : test \in Tests}

\* A run speaks for a test when it passed over these texts: the test's last run, or its last one at a
\* commit when the edits since are undone. A failure is not spoken over, neither by an undo nor, at a
\* commit, by a pass over an edit. A run sees no text of data that was edited and not committed, so
\* its pass over such data speaks for no text. Written out by test, apart from the operators the selection uses.
Same(run, test) ==
  CASE test = "coder" -> run.over.code = tree.code
    [] test = "feeder" -> run.over.data = tree.data
    [] test = "both" -> run.over.code = tree.code /\ run.over.data = tree.data
    [] OTHER -> TRUE
Stands(test) ==
  /\ last[test].passed /\ clean[test].passed /\ test \notin gone
  /\ \/ Same(clean[test], test)
     \/ /\ Same(last[test], test) /\ test \notin lost
        /\ "data" \in Rests[test] => ~last[test].unseen
readings == IF published THEN {Finding(test) : test \in {one \in Tests : Stands(one)}} ELSE {}
\* Keeps: ../promises/evidence-belongs-to-its-text.md
claims == IF published THEN {Finding(test) : test \in Tests \ Runs} ELSE {}
\* Keeps: ../promises/every-run-has-a-reason.md
gaps == IF published THEN {Question(test) : test \in Runs} ELSE {}

\* What a developer relies on, in plain facts and whatever the evidence is.
\* A run that says nothing is left to run is right: every test would pass.
\* Keeps: ../promises/evidence-belongs-to-its-text.md
GreenIsGreen == published => \A test \in Tests \ Runs : Passes(test)
\* Keeps: ../promises/evidence-belongs-to-its-text.md
RedStaysRed == published => {test \in Tests : ~last[test].passed \/ ~clean[test].passed} \subseteq Runs
\* Undoing every edit, or committing one whose tests passed, runs nothing but what is still red.
\* Keeps: ../promises/every-run-has-a-reason.md
AgainByName == published => \A test \in Runs :
  \/ ~last[test].passed \/ ~clean[test].passed
  \/ test \in gone
  \* No run sees the text of data edited but not committed, so its pass says nothing of it.
  \/ /\ "data" \in Rests[test] /\ last[test].unseen
     /\ \E piece \in Rests[test] : clean[test].over[piece] # tree[piece]
  \/ /\ \E piece \in Rests[test] : clean[test].over[piece] # tree[piece]
     /\ test \in lost \/ \E piece \in Rests[test] : last[test].over[piece] # tree[piece]

\* What is replayed: two steps of the developer at most, with every run that lands between and after them,
\* and a third where it takes back an edit that a test ran over, so its run at a commit speaks again.
\* TLC checks the longer histories.
TakenBack == \E test \in Tests :
  "code" \in Rests[test] /\ last[test].over.code # tree.code /\ clean[test].over.code = tree.code
Landed(step) == step[1] \in {"run", "stop"}
Short == Len(history) <= (IF TakenBack THEN 3 ELSE 2) + Len(SelectSeq(history, Landed))
Export ==
  IF ~published \/ ~Short THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([question |-> [after |-> history], answers |-> [runs |-> Runs]]))
================================================================
