---- MODULE SelectBudget ----
EXTENDS Naturals, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

Modes == {"late", "all", "only-b", "empty"}
Recorded == {"a", "b"}
Discovered(mode) ==
  CASE mode = "only-b" -> {"b"}
    [] mode = "empty" -> {}
    [] OTHER -> {"a", "b", "c"}

\* A and B have recorded prices. C is edited and collected early only in "all".
\* They are in the same package, so C receives its slowest recorded price.
Price(file) == IF file = "a" THEN 1 ELSE 2
Order(mode) ==
  CASE mode = "all" -> <<"a", "b", "c">>
    [] mode = "only-b" -> <<"b">>
    [] mode = "empty" -> <<>>
    [] OTHER -> <<"a", "b">>

RECURSIVE Take(_, _)
Take(order, remaining) ==
  IF Len(order) = 0 THEN {}
  ELSE LET first == Head(order)
           cost == IF Policy = "free-new" /\ first = "c" THEN 0 ELSE Price(first)
       IN IF cost > remaining THEN {} ELSE {first} \cup Take(Tail(order), remaining - cost)

Init == state = [phase |-> "start"]

Plan ==
  /\ state.phase = "start"
  /\ \E mode \in Modes, limit \in {0, 2, 3, 5}:
       LET order == IF Policy = "ignore-early-collection" THEN Order("late") ELSE Order(mode)
           admitted == Take(order, limit)
           discovered == Discovered(mode)
           run == CASE Policy = "denylist" -> discovered \ (Recorded \ admitted)
                    [] Policy = "require-collection" /\ mode = "late" -> discovered
                    [] OTHER -> discovered \cap admitted
       IN state' = [phase |-> "planned", mode |-> mode, limit |-> limit,
                    admitted |-> admitted, discovered |-> discovered, run |-> run]

\* The expected answers come from the examples at each boundary, independently
\* of Take and of how the runner interprets the admission.
Expected(mode, limit) ==
  CASE limit = 0 \/ mode = "empty" -> {}
    [] mode = "only-b" -> {"b"}
    [] limit = 2 -> {"a"}
    [] mode = "all" /\ limit = 5 -> {"a", "b", "c"}
    [] OTHER -> {"a", "b"}

NoUnadmittedRun == state.phase = "planned" => state.run \subseteq state.admitted
ExactAdmission == state.phase = "planned" => state.admitted = Expected(state.mode, state.limit)
ExactRun == state.phase = "planned" => state.run = Expected(state.mode, state.limit)

Export ==
  IF state.phase = "start" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    mode |-> state.mode, limit |-> state.limit, discovered |-> state.discovered,
    admitted |-> state.admitted, run |-> state.run
  ]))
====
