# Escapes

Ideas that passed, or would have passed, an idea review and were later shown
not to belong. Each is kept as the question that would have stopped it before
any code was written, with the pull requests it cost where it cost any. The `occam` agent asks
every one of them in its idea mode, and a reviewer an entry names asks it of
every diff. [Refine](refine.md#the-idea-loop) says
when an entry is added. `variance culprit` prints an
`escape:` line for a merge the record did not reach: that line starts the entry,
which then says which question would have seen the test.

1. **Does a neighbour's tool already own the question?** A language's own
   server or checker answers type and member questions, and variance hands
   them over rather than copying them. #423, #424, #439.
2. **Does it refine a path the project has stopped refining?** Coverage is the
   selector; a relation walk is the bridge from file graphs and is not made
   finer: no hop narrowing, per-export reach or barrel-specific work. In docs,
   file-use is the safe default and region-use the sharpest, and a claim that
   coverage beats the graph carries a measured number. #432.
3. **Does it keep alive a surface that is being removed?** A fix to a format,
   flag or command whose caller is going away has no caller worth fixing.
   #189, #190.
4. **Does it serve a case the specs mark unsupported?** A behaviour guarded
   only by framework internals and `FIXME`s for a precondition the spec rules
   out. #164.
5. **Is it downstream of where the cause lives?** A knob, hook or repair that
   an earlier stage would make unnecessary treats the symptom. #201, #356,
   #459, #2908.
6. **Does it pair things by name, order or likeness where the record is
   exact?** A different name is a different file, and the diff decides what
   changed. #321.
7. **Does it answer without a question?** A required argument stays required: a
   place or scope alone is a dump. Each answer prints the arguments of the
   narrower question instead.
8. **Does it score what is declared?** A role check is reachability against a
   declared tag: an untagged helper is no finding, and no report ranks a symbol
   by the balance of its callers.
9. **Does it make variance a debugger?** Variance explains why a run behaved as
   it did. Stepping and runtime values at any expression are out of scope, and
   extra fidelity is an opt-in layer an agent listens to, never part of the
   recording run.
10. **Does a selection ride the command line?** A large change exceeds the OS
   argument limit. A selection reaches a runner through runner integration, from
   the seams that exist.
11. **Does it explain renders or commits?** Why a component rendered has no use
   case, and what happened during a commit is too much data to operate with. The
   material is the diff and the code; a competitor's render-cause feature is out
   of scope, not a gap.
12. **Does it turn observed state into planned surgery?** A sensor reports what
   varies between the declared chart and the measured graph. An undeclared
   import is not a planned change, and a planner may read the report as
   evidence.
13. **Does it take a tool's part the record cannot answer?** A neighbour is
   absorbed only through the record: a red-first gate or a record-drawn map,
   never a second source of truth beside the test, a driver loop or an editor
   canvas.
14. **Did it happen as told?** A claim that somebody hit the problem names the
   run or the transcript line where they did; without one, the brief claims no
   harm and stands on an ask, a reproduction or an unknown it names. A brief built on an agent's list
   of its own complaints said the agent was misled, and its transcript shows it
   naming the cause and moving on. #1202, #1205.
15. **Does a later stage answer again what an earlier one settled, or guess
   past its verdict?** The index resolves every import; a question that reads
   configuration again, or guesses which unresolved specifier might be an
   importer, is a second resolver. So is retyping a test runner's defaults,
   roots and presets to say which files it takes, where the installed runner
   can be asked. The `alignment` reviewer asks it of every diff. #1387, #3012.
16. **Which completion criterion of the linked issue does the diff advance?** A
   documentation clarification does not implement automatic behavior when the
   issue explicitly leaves instruction-only solutions out. The fidelity
   reviewer checks the issue's outcome against the diff before accepting the
   link. #1774.
17. **Did `proves` produce a judged fine break and a sounding canary on a
   project we did not write, under its own type checker?** Every fixture
   compiled through a transformer that strips types, so the text served for a
   break was never type-checked. Under ts-jest with its diagnostics on and a
   strict tsconfig, the helpers a break adds failed the test file before any
   case ran: the canary said nothing, every fine break read untried, and a
   typed function a break emptied read not judged. #2562.
18. **Does the verdict reach whoever acts on it?** A row in a comment that a bot
   edits in place turns no check red and notifies nobody. In one day six pull
   requests merged with CodeRabbit's Alignment failed, read before the verdict
   landed or behind a check that said skipped. And a rule a reviewer may wave
   through is no rule: the `alignment` reviewer named the same duplicates and
   marked them not blocking. #2653.
19. **Can the thing under check own the step, instead of a second run checking
   it from outside?** Replays of a TLA+ case forgot to compare some answers. The
   first fix swapped a wrong answer into each case and ran the replay again to
   see whether it noticed: a second reader of which test ran which case, a
   variable that switched what a test compares with, and 211 s on every pull
   request. A harness that makes the comparison itself leaves nothing to forget
   and runs nothing twice. #2977.
20. **Can the evidence this decision reads tell its two causes apart, and is
   there a run that can?** Where it cannot, reading it more closely guesses.
   `proves` compared how copies of one test ended to infer whether they had
   collided, and each review found another way copies collide without
   differing. One run with nothing beside it says which it was. The fidelity
   reviewer asks it of every diff that infers a cause. #2957.
21. **When an answer comes to cover more cases, does every reader still act
   rightly on the new ones?** A miss that meant "this job was never given the
   credential" was widened to "GitHub did not issue it this time". Test shards
   read the first alike and divide the files by count; one shard reading the
   second alone would divide them differently and drop a file. Name each reader
   of the answer and what it does with it, and give a new case its own answer
   where one of them would do wrong. One function tells the cases apart, and
   every reader asks it: an accepted difference became `ignored` beside a field
   that five surfaces each read for themselves, #3470. The alignment reviewer
   asks it of every diff that widens an answer. #3078.
22. **When a change removes a state or an option from a shared function, does
   every caller lose it in the same change?** `covering` stopped tracking
   disabled code while `review` and `grow` still passed it to the
   `coveringChange` they share, so one region had two answers and an option
   chose between them. The work was split by command; the split had to follow
   the shared function. The `alignment` reviewer asks it of every diff that
   deletes a state. #3075.
23. **When two readers share a rule that can answer "not known", is what that
   answer means stated once, by the rule?** The placement of recorded regions
   returned the lines it was unsure of without the reason, so `covering` in
   TypeScript and `ask uses` in Rust each wrote the sentence. They then read a
   region with no known lines two ways: one kept it, the other dropped it, and
   with it the case that stopped after entering it. The `alignment` reviewer
   asks it of every diff that gives an answer a second reader, and runs one
   such region through both. #3075.
24. **Is "nothing changed" a value the rule takes, or an absence each reader
   answers for itself?** The placement of an unedited file carried no edit, so
   TypeScript and Rust each placed its regions without the rule, beside the
   rule's own answer for an edit with no hunks. Tests then stood in an edited
   file without its edit, and passed on a path the product never takes. The
   `alignment` reviewer asks it of every early return beside a shared rule,
   except where the rule has no input. #3075.
25. **When a rule makes more tests run, how many does it add on a change that has
   no connection to them, and who pays?** Selection exists to shorten the wait
   for tests. #3070 kept every test that started a program selection cannot read,
   and stated its own cost, 164 test files on every change, without asking what
   that cost people who do not have the problem. On #3130, 136 of 194 integration
   files here ran for no reason in the change. The author answers with the count
   from one unrelated change, and the `occam` agent asks it of the idea. #3070.
26. **When a person can already do this with a button, does the platform do it
   for a program too?** The idea review of the automatic revert named GitHub's
   Revert button as the cheapest alternative and stopped there, because a person
   has to press it. GitHub offers the same revert through its API. The first
   build committed, pushed and opened the revert by hand instead, and a second
   way to log in to git, a reading of conflicts and a guard against the job's
   hooks came with it. The `occam` agent asks it of the idea, and the author
   again before writing a mechanism. #3157.
27. **When one signal is missing, does the answer change for a part of the change
   that another signal still answers?** Selection chose between the record and
   the imports for a whole run. An edit whose test the record held was skipped
   once an unreadable lockfile stood beside it. The model made the same choice in
   its plan and in the contract it was checked against, so the checker agreed
   with both, and so did every reviewer. An outside reader found it by putting two
   ordinary changes together. The `alignment` agent asks it of a change that
   reads more than one source, and the author asks it of the model: does the
   contract say what each source answers alone? #3165.
28. **When a new caller needs a different answer from an existing rule, does the
   rule take the fact it lacks, or does the caller go around it?** `coverage
   --bridges` prepared journeys from the nearest record, where the count read the
   one of the selected mainline. The fix handed preparation a list of records, a
   second way to choose them, though the rule that finds the nearest record
   already takes the selected mainline. The same change gave its flag a refusal of
   its own beside the command's, with advice every caller needed. The author asks
   it of each fix, after review as before it, and the `alignment` agent of each
   parameter that skips a rule and each branch on a new flag. #3170.
29. **Does asking whether a lock is held take the lock?** A question learned that
   `variance daemon` runs by locking, for a moment, the file the daemon locks to
   keep a checkout to itself. A daemon that started in that moment was refused as
   a second one, and the fix tried five times, 10 ms apart. One file answered two
   questions: who keeps the checkout, which only a daemon asks, and whether a
   daemon runs, which everybody asks. The author asks it of each lock that
   somebody looks at without wanting it, and the `alignment` agent of each retry
   around a lock. #3177.
30. **Is a fact of one answer kept in something that outlives the answer?**
   Whether the index held every edit made before a question chose which set of
   tools the server listed, so one wait for the daemon changed the list for every
   client after it. The answer's own date line needed the fact and nothing else
   did. The host now hands it to the one call it is true of. The author asks it
   of each getter that a request reads and another request sets, and the
   `alignment` agent of each branch that picks between two served surfaces. #3177.
31. **Does a decision function return the decision, or a part the caller has to
   finish?** `sorted` split the paths that moved into those that count by name
   and those git must be asked about, and the wiring around `variance daemon`
   joined the two again with three more rules. The function was tested and the
   answer was not. Moving the rules alone left the flags they read in the wiring,
   which finished the answer again, and so did a flag from git beside the paths.
   Everything that may have moved is now told the same way, and one call beside
   the index says whether it is read from any of it. The author asks it of each exported
   function whose result the shell combines with another condition, and the
   `alignment` agent of each `||=` in a shell. #3177.
32. **Is one fact told on two channels?** A run told failed walks on one channel
   and every unwritten file on another. The exit code read the second, the lock
   the next command reads was marked from the first, and a detached run that
   could not write its questions told nobody. The first repair shared the rule
   between the two commands and left both channels. One list now carries every
   failure with its reason, and every reader asks whether it is empty. The
   author asks it when a change adds a callback, a field or a flag beside one
   that already reports the same event. #3177.
33. **Does the task name a mode of a shared step, where the caller already hands
   that step the thing the mode changes?** A trial of test selection was asked
   for as a mode of the review action. The first build gave the action an input
   that turned the same step from one that skips tests into one that runs them
   all, with a pair of commands only the action could call. The action already
   takes the test command, so a command that wraps it holds the trial and
   leaves the action one behaviour. The issue's own wording was read
   as the design. The `occam` agent asks it of an idea that adds an input, an
   option or a mode. #3270.
34. **Is a function called from the file it was written in, or from the file its
   role puts it in?** The rule that a trial counts only a first attempt called
   the one function that reads the attempt, as "one implementation" asks, and
   that function stood in the shell of `variance carry`. The decision then
   imported a shell. Finding the function answered whether to write a second
   one, and nobody asked where the first belongs. It now stands beside the
   other facts of a workflow host, and the shell and the decision both import
   it. The author asks it of each function a change starts to call from another
   file, and the `alignment` agent of each new import of a command's file. #3270.
35. **When a change adds a cheaper way to hand over an input, does every caller
   of the old way move to it in the same change?** `coverage
   --deferrable-imports` read the import graph from the tree the addon already
   holds, because handing it over whole failed the repository-size check, and
   `distill`, the walk's first caller, went on handing it over. The check's
   baseline listed `distill`, and that entry was read as a reason to leave it,
   though a baseline records debt. The old way is now deleted. The author asks
   it of each second constructor of one structure, and the `alignment` agent of
   each baseline entry a body cites. #3389.
36. **When a shared reader is corrected for one caller, was every other caller
   run on the corrected answer before one was left on the old one?**
   `importReferences` was made to follow a name by scope in the native function
   it reads, and the callers were listed from the TypeScript side alone. Test
   selection calls the same function from Rust. Told so, the author gave
   selection the old reading beside the new, with a reason and no run. Joined,
   no selection test failed, yet tests were lost: a parameter, and then a local
   read from a context or a ref, that held the import had been found only
   because the two were spelled alike. The author
   asks what the old answer caught by accident and writes that case, lists the
   Rust callers of each native function a change alters and runs their tests on
   it, and the `alignment` agent asks for the failing case behind each caller
   kept apart. #3389.
37. **When a corrected answer costs another caller a case, does the fix put
   back what was lost, or start a rule for the wider case?** The tests question
   36 names were lost because a parameter may hold the import it is spelled
   like. The fix set out to follow what any parameter may hold: first by pairing
   calls with functions, then by listing the forms that hand a value out. Each
   review found a form the list lacked, and the last found tests `main` runs and
   the change did not. The walk now reports those reads apart and selection
   counts them, a few lines that lose nothing by construction. The author asks
   it before writing a rule in a caller the task did not name, and the `occam`
   agent of each mechanism that answers more than the case that was lost. #3389.
38. **Does the change extend a condition that stands in a shell, because the
   condition was already there?** `variance reach` chose the files it walks from
   by their extension, in the command's own file. A template an Angular
   component names had to be walked too, and the change added a second test, of
   the graph, beside the first. The walk already refuses over what the graph
   lacks, so which files start it was the walk's to say, and the old filter had
   been read as a decision about where that belongs. One function beside the
   walk now holds both tests. The author asks it of each condition a change adds
   to a command's file, and the `alignment` agent of each new `filter` or `if`
   there that reads what a mechanism returned. #3402.
39. **When a feature is split between two programs, does each answer sit in the
   half that already has its reader?** A comment on an edited file goes on the
   line that changed. The action's poster was given that choice because it was
   the half that fetched the pull request's diff, and it cannot load the CLI,
   so it grew a second reader of patches, and a second join of a path to the
   top of the repository. The reason given for keeping them was that the CLI
   could not see that diff. An input can be carried: the action now fetches the
   diff and hands it over, the CLI chooses the line, and the poster posts what
   it is given. The author asks it before writing a parser in a script, and the
   `alignment` agent of each "this side cannot load it" a body cites. #3440.
40. **When a step gains a second output, can the first still be made without
   it?** The action asked one CLI call for both the conversation comment and the
   comments on the edited files. A CLI that lacked the new flag then refused
   both, so the action ran the old call again as a fallback, and the older
   comment had two paths. Each output now has its own call, and the new one
   failing is a warning. The author asks it before adding a flag to a call that
   already makes something, and the `alignment` agent of each `elif !` or `||`
   that repeats a command with fewer flags. #3440.
41. **Is an input the step could not read handled as if it were empty?** When
   GitHub did not return the pull request's diff, the comments on the edited
   files went on the whole file, the place meant for a file with several changed
   blocks. A posted comment keeps its place, so one failed request would have
   fixed it there for every later run. The flag was optional and its absence
   read as an empty diff. It is now required, and a run without the diff leaves
   the comments as they are. The author asks it of every `?? ''` and `?? []` on
   an input somebody else fetches, and the `alignment` agent of each optional
   flag whose absence only makes the answer worse. #3440.
42. **When an input's meaning comes to depend on other inputs, which file holds
   that rule, before any step reads it?** The action's `comment-on-edits` went
   from off to on where the job has what it needs, quiet unless the workflow
   asked. The brief listed every case, and the design named no owner for them,
   so each was written where its value was at hand: a flag in the shared GitHub
   module, a condition in the workflow file, a shell step, the poster. Each red
   verdict moved one piece to the next place. In the last rounds the rule had its
   file, and the scripts still boiled GitHub's answer down to a yes or no for it,
   and still chose which failures a workflow that did not ask hears of. One file
   without I/O now takes the inputs, GitHub's answer and each failure as they
   came, and answers with what to do and the line to say. The author names that
   file in the design, and the `alignment` agent asks it of each new `if`,
   `catch` or `[ ]` in an action that reads more than one input. #3461.
43. **When a second step must ask what an existing step works out inline, is that
   answer first given a name both steps call?** Whether an accept still holds
   needs what the gate already knew: what differs between two pictures, outside
   the places the project ignores. The gate worked that out in the middle of its
   verdict, so the accept put the same parts together again beside it, over a
   comparison that pairs rows differently. Its own rule then went to `core`, next
   to the grid it read, and became public with one caller. One function now
   compares two pictures for both, and the rule stands where it is asked. The
   author asks it in the design, of each question the new step puts to evidence,
   and the `alignment` agent of each new function whose calls another function
   already makes in the same order. #3470.
