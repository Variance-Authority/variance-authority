------------------------- MODULE SelectionLoop -------------------------
\* What a developer's next run selects, after any order of edits, undos, commits, runs, stopped
\* runs, branch switches and pulls. A run leaves evidence that the next one skips tests on, and this
\* follows how that evidence moves. Which source answers for one change is `SelectionHandover`'s.
EXTENDS Naturals, Sequences, TLC, Json

CONSTANTS Policy, Depth
VARIABLES tree, mine, on, pulled, last, held, landed, phase, spoiled, history
vars == <<tree, mine, on, pulled, last, held, landed, phase, spoiled, history>>

\* The record measures "code" and keeps the text a run read of it, committed or not. "data" is a
\* file it cannot measure, such as JSON, and it keeps nothing of one but the commit the run was at.
Pieces == {"code", "data"}
Unkept == IF Policy = "keeps-no-text" THEN Pieces ELSE {"data"}
\* "spare" enters another function of the edited code file, so no step here concerns it.
Rests == [coder |-> {"code"}, spare |-> {}, feeder |-> {"data"}, both |-> {"code", "data"}]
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

\* What a run of a test leaves: whether it passed, the texts it ran over, and what its commit held.
Evidence(test) == [passed |-> Passes(test), over |-> tree, base |-> Committed]

\* Whether the next run selects the test, on the evidence held.
Selected(test) ==
  LET one == held[test]
      rests == IF Policy = "charges-the-file" /\ test = "spare" THEN {"code"} ELSE Rests[test]
      Unknown(piece) == piece \in Unkept /\ one.over[piece] # one.base[piece]
  IN CASE Policy = "compares-to-head" -> ~one.passed \/ \E piece \in rests : tree[piece] # Committed[piece]
       \* A text that was not kept is read as its commit's.
       [] Policy = "unkept-is-committed" -> ~one.passed \/ \E piece \in rests :
            tree[piece] # IF piece \in Unkept THEN one.base[piece] ELSE one.over[piece]
       [] Policy = "unknown-runs-all" /\ (\E other \in Tests, piece \in Unkept :
            piece \in Rests[other] /\ held[other].over[piece] # held[other].base[piece]) -> TRUE
       [] OTHER -> ~one.passed \/ \E piece \in rests : Unknown(piece) \/ one.over[piece] # tree[piece]
Runs == {test \in Tests : Selected(test)}

\* `last` is what truly ran. `held` is what the policy remembers of it, and the right one forgets nothing.
Begun == [test \in Tests |-> [passed |-> TRUE, over |-> First, base |-> First]]
Init ==
  /\ tree = First /\ mine = First /\ on = "mine" /\ pulled = FALSE
  /\ last = Begun /\ held = Begun /\ landed = [commit |-> First, code |-> First.code]
  /\ phase = "start" /\ spoiled = FALSE /\ history = <<>>
\* The first run of all four tests is over, and it passed.
Begin ==
  /\ phase = "start"
  /\ phase' = "working"
  /\ UNCHANGED <<tree, mine, on, pulled, last, held, landed, spoiled, history>>

Working == phase = "working" /\ TLCGet("level") < Depth
Did(step) == history' = Append(history, step)
\* A policy that takes the text that a step brought for text that was run.
Taken == [test \in Tests |-> [held[test] EXCEPT !.over = tree', !.base = tree']]

Edit(piece, text) ==
  /\ Working /\ on = "mine" /\ text # tree[piece] /\ text # Committed[piece]
  /\ tree' = [tree EXCEPT ![piece] = text]
  /\ Did(<<"edit", piece, text>>)
  /\ UNCHANGED <<mine, on, pulled, last, held, landed, phase, spoiled>>
Undo(piece) ==
  /\ Working /\ tree[piece] # Committed[piece]
  /\ tree' = [tree EXCEPT ![piece] = Committed[piece]]
  /\ Did(<<"undo", piece>>)
  /\ UNCHANGED <<mine, on, pulled, last, held, landed, phase, spoiled>>
Commit ==
  /\ Working /\ ~Clean
  /\ mine' = tree /\ tree' = tree
  /\ Did(<<"commit">>)
  /\ held' = IF Policy = "commit-is-a-run" THEN Taken ELSE held
  /\ UNCHANGED <<on, pulled, last, landed, phase, spoiled>>
Switch ==
  /\ Working /\ Clean
  /\ on' = IF on = "mine" THEN "theirs" ELSE "mine"
  /\ tree' = IF on = "mine" THEN Theirs ELSE mine
  /\ Did(<<"switch">>)
  /\ held' = IF Policy = "switch-is-a-run" THEN Taken ELSE held
  /\ UNCHANGED <<mine, pulled, last, landed, phase, spoiled>>
\* A pull that would conflict is no step here.
Pull ==
  /\ Working /\ Clean /\ on = "mine" /\ ~pulled /\ mine.data = "first"
  /\ pulled' = TRUE
  /\ mine' = [mine EXCEPT !.data = Theirs.data]
  /\ tree' = mine'
  /\ Did(<<"pull">>)
  /\ held' = IF Policy = "pull-is-a-run" THEN Taken ELSE held
  /\ UNCHANGED <<on, last, landed, phase, spoiled>>

Select ==
  /\ Working
  /\ phase' = "selected"
  /\ UNCHANGED <<tree, mine, on, pulled, last, held, landed, spoiled, history>>

\* Issue 769: the code reads an unkept text as its commit's, so a tree that is back at that commit
\* looks as if nothing changed. What the code holds after such a run is not what this model holds.
Missed == \E test \in Tests :
  LET one == last[test]
  IN /\ one.passed /\ "data" \in Rests[test]
     /\ one.over.data # one.base.data /\ tree.data = one.base.data
     /\ "code" \in Rests[test] => one.over.code = tree.code

\* Issue 3059: the code dates a test that the last run left out by the commit it last ran at. An edit
\* that was committed since then is charged to it, although it ran over that same text before the commit.
\* Where the record's own text of the code is not the commit's, "spare" is charged with the whole file.
\* The same issue skips a test when the edit is taken back. That takes a third developer step, which
\* TLC judges here and no saved case holds.
\* `landed` is what the last run's commit held, and the text of the code that the record now holds.
Recharged == \E test \in Tests \ (Runs \cup {"feeder"}) :
  /\ last[test].base.code \notin {landed.commit.code, tree.code}
  /\ test = "spare" => landed.code # landed.commit.code

Run(kind) ==
  /\ phase = "selected"
  /\ kind = "stop" => Runs \cap (Early \cup Cut) # {}
  /\ LET done == IF kind = "stop" THEN Runs \cap Early ELSE Runs
         cut == IF kind = "stop" THEN Runs \cap Cut ELSE {}
         Unfinished(test) == [last[test] EXCEPT !.passed = FALSE]
     IN /\ last' = [test \in Tests |-> CASE test \in done -> Evidence(test)
                      [] test \in cut -> Unfinished(test) [] OTHER -> last[test]]
        /\ held' = [test \in Tests |->
             CASE test \in done -> [Evidence(test) EXCEPT !.passed = @ \/ Policy = "forgets-red"]
               [] test \in Runs /\ Policy = "credits-unfinished" -> [Evidence(test) EXCEPT !.passed = TRUE]
               [] test \in cut -> Unfinished(test)
               [] OTHER -> held[test]]
  /\ Runs # {}
  /\ phase' = "working"
  /\ landed' = [commit |-> Committed, code |-> IF Runs \cap {"coder", "both"} = {} THEN landed.code ELSE tree.code]
  /\ spoiled' = (spoiled \/ Missed \/ Recharged)
  /\ Did(<<kind>>)
  /\ UNCHANGED <<tree, mine, on, pulled>>

Next ==
  \/ Begin
  \/ \E piece \in Pieces : Undo(piece) \/ \E text \in {"first", "second", "broken"} : Edit(piece, text)
  \/ Commit \/ Switch \/ Pull \/ Select \/ Run("run") \/ Run("stop")

\* One history stands for all that lead to the same place. The search is breadth first, so it is a shortest one.
Place == <<tree, mine, on, pulled, last, held, landed, phase, spoiled>>

pending == phase = "working"
published == phase = "selected"
\* Of every test: does its last run still speak for it?
Question(test) == <<test, "next run", "stands">>
Finding(test) == [subject |-> test, scope |-> "next run", question |-> "stands", outcome |-> TRUE]
requested == IF phase = "start" THEN {} ELSE {Question(test) : test \in Tests}

\* What truly ran supports a skip only where it passed over these texts, and only where the texts
\* are known: a kept one always is, and an unkept one is where it was the commit's. Written out by
\* test, apart from the operators the selection uses.
CodeStands(test) == last[test].over.code = tree.code
DataStands(test) == last[test].over.data = tree.data /\ last[test].base.data = tree.data
Stands(test) == last[test].passed /\
  CASE test = "coder" -> CodeStands(test)
    [] test = "feeder" -> DataStands(test)
    [] test = "both" -> CodeStands(test) /\ DataStands(test)
    [] OTHER -> TRUE
readings == IF published THEN {Finding(test) : test \in {one \in Tests : Stands(one)}} ELSE {}
claims == IF published THEN {Finding(test) : test \in Tests \ Runs} ELSE {}
gaps == IF published THEN {Question(test) : test \in Runs} ELSE {}

\* What a developer relies on, in plain facts and whatever the evidence is.
\* A run that says nothing is left to run is right: every test would pass.
GreenIsGreen == published => \A test \in Tests \ Runs : Passes(test)
RedStaysRed == published => {test \in Tests : ~last[test].passed} \subseteq Runs
\* A test that passed over these same texts runs again for one reason: its data was not committed.
AgainByName == published => \A test \in Runs :
  \/ ~last[test].passed
  \/ \E piece \in Rests[test] : last[test].over[piece] # tree[piece]
  \/ "data" \in Rests[test] /\ last[test].over.data # last[test].base.data

\* What is replayed: two steps of the developer at most, with every run that lands between and after them.
\* TLC checks the longer histories.
Landed(step) == step[1] \in {"run", "stop"}
Short == Len(history) <= 2 + Len(SelectSeq(history, Landed))
Export ==
  IF ~published \/ spoiled \/ Missed \/ Recharged \/ ~Short THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([question |-> [after |-> history], answers |-> [runs |-> Runs]]))
================================================================
