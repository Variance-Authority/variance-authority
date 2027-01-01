------------------------ MODULE AcceptedDifference ------------------------
\* Promises: ../visual-review.md
\* Part: visual review in CI, after a person accepted a story's difference on a pull request
\*   and the main branch may have stored another picture of that story.
\* Question: is the difference the check shows now one that person already agreed to?
\* If wrong: a green check hides a change nobody looked at, or two pull requests that change
\*   separate places of one picture make each other ask again.
\* Leaves out: when two pixels count as different (VisualEvidence), which pictures a run
\*   restores, and whether the person was shown the baseline the accept is kept with.
\* Held by: `observeAgainstBaseline` (`packages/observe/src/accepted.ts`) and `accept`, through
\*   `packages/cli/src/commands/carry-accepted.tla.test.ts`, on real pictures and stores.
EXTENDS Naturals, Sequences, FiniteSets, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `accept-is-the-baseline`: the drawing is compared with the accepted picture, not with main's.
\*   `dropped-when-main-moved`: the accept is forgotten once main's picture changed anywhere.
\*   `place-by-place`: each place is judged alone, though it is part of a larger difference.
\*   `drawing-only`: the drawing is what was accepted, and nobody asks what it now replaces.
\*   `places-line-up`: a picture that grew is judged place by place, as if nothing had shifted.
CONSTANT Policy
VARIABLE state

Subject == "fixture:a"
None == <<>>

\* A picture is what is drawn at each place. Places 1 and 2 touch, 3 and 4 stand apart from
\* every other, and a picture with a fourth place is wider.
Mixes(one, two) == {[i \in DOMAIN one |-> IF i \in kept THEN one[i] ELSE two[i]] : kept \in SUBSET DOMAIN one}

World(before, accepted, now, draws) == [before |-> before, accepted |-> accepted, now |-> now, draws |-> draws]
SameSize ==
  UNION {{World(<<0,0,0>>, accepted, now, draws) : draws \in Mixes(accepted, now) \cup {[accepted EXCEPT ![1] = 2]}} :
    accepted \in {<<1,0,0>>, <<1,1,0>>}, now \in {<<0,0,0>>, <<0,0,1>>, <<0,1,0>>, <<1,0,0>>, <<2,0,0>>}}
Wider == {World(<<0,0,0>>, <<0,0,0,1>>, now, draws) :
            now \in {<<0,0,0>>, <<1,0,0>>, <<0,0,0,1>>}, draws \in {<<0,0,0,1>>, <<1,0,0,1>>}}
NoBaseline == {World(before, <<1,0,0>>, now, draws) :
                 before \in {None}, now \in {None, <<0,0,0>>, <<1,0,0>>, <<2,0,0>>}, draws \in {<<1,0,0>>, <<2,0,0>>}}
Grown == {World(<<0,0,0>>, <<1,0,0>>, <<0,0,0,1>>, draws) : draws \in {<<1,0,0,1>>, <<1,0,0>>}}
Lost == {World(<<0,0,0>>, <<1,0,0>>, None, draws) : draws \in {<<1,0,0>>, <<2,0,0>>}}

\* `main` is the picture the main branch holds; `kept` is the pair an accept wrote down.
Init == \E world \in SameSize \cup Wider \cup NoBaseline \cup Grown \cup Lost :
  state = [stage |-> "new", world |-> world, main |-> world.before, kept |-> None]
Accept == state.stage = "new" /\ state' = [state EXCEPT !.stage = "accepted", !.kept = <<state.main, state.world.accepted>>]
Move == state.stage = "accepted" /\ state' = [state EXCEPT !.stage = "moved", !.main = state.world.now]
Ask == state.stage = "moved" /\ state' = [state EXCEPT !.stage = "asked"]
Answer == state.stage = "asked" /\ state' = [state EXCEPT !.stage = "answered"]
Next == Accept \/ Move \/ Ask \/ Answer

Scope == state.world
Finding(outcome) == [subject |-> Subject, scope |-> Scope, question |-> "verdict", outcome |-> outcome]
pending == state.stage = "asked"
published == state.stage = "answered"
open == pending \/ published

\* --- What is so, from the four pictures of the world.
\* The differences a person sees between two pictures: one for each group of touching places,
\* or the whole picture when there is nothing to compare place by place. A place in a picture
\* of one width is not known to be the same place in a picture of another.
Groups == {{1, 2}, {3}, {4}}
Seen(from, to) ==
  IF Len(from) # Len(to) THEN {[wide |-> 0, at |-> {}, from |-> from, to |-> to]}
  ELSE {[wide |-> Len(from), at |-> at, from |-> [i \in at |-> from[i]], to |-> [i \in at |-> to[i]]] :
          at \in {{i \in group \cap DOMAIN from : from[i] # to[i]} : group \in Groups} \ {{}}}

\* A picture somebody accepted whole is agreed to again where main has nothing to set beside it.
AgreedTo(w) ==
  \/ Seen(w.now, w.draws) \subseteq Seen(w.before, w.accepted)
  \/ w.now = None /\ w.draws = w.accepted
Plain(now, draws) == IF now = None THEN "new" ELSE "changed"
readings ==
  IF ~open THEN {}
  ELSE {Finding(IF Scope.now = Scope.draws THEN "unchanged"
                ELSE IF AgreedTo(Scope) THEN "accepted" ELSE Plain(Scope.now, Scope.draws))}
requested == IF ~open THEN {} ELSE {<<Subject, Scope, "verdict">>}
\* The run holds every picture it judges, so it leaves nothing unanswered.
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == {}

\* --- What the step does, from main's picture, the drawing and the pair it kept.
Before == state.kept[1]
Agreed == state.kept[2]
Draws == state.world.draws
At(picture, i) == IF i \in DOMAIN picture THEN picture[i] ELSE 9
Differs(one, two) == {i \in 1..4 : At(one, i) # At(two, i)}
Shown == Differs(state.main, Draws)
Moved == Differs(Before, state.main) \cup Differs(Agreed, Draws)
\* The place, and the one beside it when both differ.
Joined(i, places) == IF i \in {1, 2} THEN places \cap {1, 2} ELSE {i}
Covered == \A i \in Shown : Joined(i, Shown \cup Differs(Before, Agreed)) \cap Moved = {}
SameShape == Len(Before) = Len(Agreed) /\ Len(Agreed) = Len(state.main) /\ Len(state.main) = Len(Draws)

Holds ==
  CASE Policy = "contract" -> Moved = {} \/ (state.main = None /\ Draws = Agreed) \/ (SameShape /\ Covered)
    [] Policy = "accept-is-the-baseline" -> Draws = Agreed
    [] Policy = "dropped-when-main-moved" -> Before = state.main /\ Draws = Agreed
    [] Policy = "place-by-place" -> Moved = {} \/ (SameShape /\ Shown \cap Moved = {})
    [] Policy = "drawing-only" -> \A i \in Shown : At(Draws, i) = At(Agreed, i)
    [] Policy = "places-line-up" -> Covered
Told == IF state.main = Draws THEN "unchanged" ELSE IF Holds THEN "accepted" ELSE Plain(state.main, Draws)

\* Keeps: ../promises/approval-holds-for-what-was-approved.md
claims == IF ~published THEN {} ELSE {Finding(Told)}

Text(picture) ==
  IF picture = None THEN "none"
  ELSE ToString(picture[1]) \o ToString(picture[2]) \o "." \o ToString(picture[3])
       \o (IF Len(picture) = 4 THEN "." \o ToString(picture[4]) ELSE "")
Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [name |-> "accepted " \o Text(Scope.accepted) \o " over " \o Text(Scope.before)
                            \o "; main holds " \o Text(Scope.now) \o "; draws " \o Text(Scope.draws),
                 subject |-> Subject, before |-> Text(Scope.before), accepted |-> Text(Scope.accepted),
                 now |-> Text(Scope.now), draws |-> Text(Scope.draws)],
   answers |-> [verdict |-> Told]]))
===========================================================================
