# Where one test goes, in order

`variance story` gives the code one test ran, in the order it ran it: each
function, the branch taken at each `if`, the branches never taken, and loop
counts, in one answer under 5,000 characters. Of the root
`variance.config.json` it reads only `suites` and `cacheRoot`, to find where
stories are kept.

Before recording a new story, ask with `--name` and `--file`. If no story
exists and the coverage record includes first visits for that case, the
answer lists the test lines in the order first reached and the functions
each first ran, by package. Hook visits are separate. Use any recorded
timings to find slow steps. First visits alone give no repeat counts or
order for later visits.

For a Playwright case the same answer ends with the page paths it visited, in
order, and the functions that ran on each; use it to learn which page a piece
of code belongs to. Where the router renders the next page before it changes
the address, as Next.js does, that page's components are listed under the path
being left as well. A path is as the page had it, with no query or hash, and is
not a route pattern. A path with nothing under it was visited, and the record
has no code for it: the page has no collector, or left for another origin
before its code was read. A function listed under `no page path known` ran in
the case, and the record cannot say on which path. A retried case lists the
paths and endpoints of the last attempt that opened a browser context, so what only an earlier attempt ran is there too. If
a Playwright answer lists no paths, its record has none: run the spec once and
ask again. A case of any other runner never has them. Once a story of the case
is recorded, the answer is the story, which has no paths.

After the paths come the endpoints the case's pages asked of the application's
own origin by `fetch` or XHR, each with who answered. Use them to see what a
test really exercises: the page got one `mocked by the test` from the test, so it
says nothing of the handler behind it unless the test's route asked the server
itself with `route.fetch()`, and one `answered by the server` reached it.
`cached by the browser` asked nobody that time. `not known` is a request that
failed, a read whose answer was not whole when the page left, or whose browser does not
say: outside Chromium a mock is always `not known`. An API on an origin
of its own is not listed. The list names no handler: ask `variance covering`
which tests ran one. `asked no endpoint of its own origin` is an answer; no
word of endpoints at all means the record kept none.

It is for a close look at a few tests, never at a suite. Record one only when
you can write the question in one line about named tests: which path does this
test take through this function, why does it pass or fail, does it reach the
real code or a mock. Read the source first, and record only when it leaves the
question open:

- **You are about to change code you do not know, and reading does not show what
  runs**: a call through an interface, a plugin, a handler registered
  elsewhere. Ask `covering --file <path> --function <name> --hops` for the
  tests that run it. `--hops` lists the nearest test files first; record the
  first three tests it lists, and no more. Open the files and lines the
  steps name. A `✗` marks a branch the reading did not observe. Rerun
  after an edit before drawing conclusions about whether the tests pass.
- **A test's result surprises you and nothing names the cause**: an assertion
  failed on a value made elsewhere, or a test passes when it should not. Find
  the step where the route left the path you expected, or the `✗` on the
  branch the test is named for.
- **A test fails on some runs and passes on others.** Ask
  `story --name <name> --compare outcome` first: with no story recorded, it
  compares the runs the coverage record kept of the test over the same code,
  by the regions each reached and the test line each was charged to. When that
  names nothing, record the test until it has both passed and thrown, twice
  each if you can, and ask again. Do not diff two routes yourself:
  async code runs in a different order on every run, so most of what differs is
  not the cause. The comparison lists only what every run on one side did and
  no run on the other did.
- **A test passes alone and fails with its file**, or fails alone and passes
  with it. Record it alone with `-t` under `VARIANCE_AUTHORITY_STORY=alone`,
  then with its whole file under `VARIANCE_AUTHORITY_STORY=file`, twice each,
  and ask `story --name <name> --compare alone,file`.
- **You need to know where one object went, or where it came from**: which
  provider's value reached a component as a prop, whether a wrapper passed a
  config on or made a new one. Follow the ref, read as the step lines below
  say, from step to step: the first step handed a new ref where you expected
  the same one is where the replacement arrived. The story does not show what made it;
  a module's `» holds` line names it when it is a top-level binding. A return
  value is not shown, so a value read with `useContext` or a hook shows only
  where it is handed on.
- **Two tests or more differ in their setup and in their result**: the flag
  on fails and off passes, the default user passes and Mike fails. Record each
  under `VARIANCE_AUTHORITY_STORY=1`, twice if you can, and name every one:
  `story --name <one> --name <other>`. Each case is a side, set against the
  others as readings of one case are; name a case two files hold as
  `<file> > <name>`.

Never record:

- **A run that names anything but test files.** A run records every test it
  runs, so a directory, a package, a pattern or no argument records all of
  them. Pass one test file, and `-t` with the test's name when you have it;
  for the tests `covering` names, pass their files and names. Never in CI.
- **A performance test or a benchmark**, or a test for a question about time. A
  loop that runs thousands of times runs many times slower while recorded, and
  a test's story has no times; the test's own line times come from `story --name`
  with no story recorded. If a story shows a loop count in the thousands, or
  prints that the recording filled up, choose another test, or
  [leave the loop out](selection-wiring.md#leave-a-hot-loop-out-of-the-recording). Which work a loop
  does again, and which work outgrows its list, are questions of counts, and
  `--repeats`, `--growth` and `--amplifiers` answer them from small tests.
- **To find which tests run a line.** That is `covering`, from the record every
  run already keeps.
- **For what an object holds, or a value no function was handed.** A story
  shows what the code emitted — `console` lines, Eyes queries and events, `vae`
  announcements — and what each function step was handed: primitives as they
  are, an object as a ref and its kind, such as `ref5 Object` or
  `ref3 react.memo`, never its contents. A React kind such as `react.memo`
  needs `@variance-authority/react/story` in the suite's setup files; without
  it, a memo or a context is `Object`, no note says when a `Suspense`
  boundary fell back or unlocked, and no component's `handed` line opens with its
  instance and render, such as `#3.2`: instance 3, the second props it was given.
  Add a `console.log` of the value in the code under test, not in the test, and
  record again, or use a debugger at the line it names.
- **When a stack trace already names the line.** Open that line.

```bash
VARIANCE_AUTHORITY_STORY=1 yarn vitest run src/cart.test.ts -t "removes the last item"
VARIANCE_AUTHORITY_STORY=1 yarn jest src/cart.test.ts -t "removes the last item"
```

Every test the run runs writes its story, and a test keeps its last 16, one
per run: its readings. `story` reads the newest and prints how many are kept.
Set the variable to a label in place of `1` to name a run's readings, such as
`VARIANCE_AUTHORITY_STORY=flag-on`; `--label <label>` reads the newest under
one label, and a reading with no label is `1`. Recording needs the suite set
up with `@variance-authority/sense`. When `story` answers `no story in this checkout`
after such a run, check that the test ran and was not skipped. If it did, the
project does not record stories: answer from the source, say the route was not
read from a story, and do not record more tests to find one.

A story is the code as it was when the test ran. After an edit to the test, to
any file on its route, or to its mocks or config, run the test again with the
variable before you quote its story.

Then read it:

```bash
variance story --name "cart > removes the last item"
variance story --file src/cart.test.ts --format json
```

`--file` is the test file's path in the checkout, and `--name` is the test's
whole name as the runner reports it, its `describe` blocks and its own name
joined with ` > `. Neither is matched as text: a path or a name no story was
written for is answered as that. When `--file` alone names a file with several
recorded tests, the answer lists them with their visit counts and readings and
prints no route; add the `--name` of the one you want. A test that ran under
several Playwright projects is listed once for each; `--project <name>` names
one, here and on every side of a comparison. `--root
<path>` reads the stories of the checkout at that path.

In the JSON, every declaration and every branch carries `at`, its
coordinate: the file, `#`, then the declaration's name and its region's path —
`src/cart.ts#Cart/removeItem/if#0/then`, or `src/format.ts#module` for a top
level — with `~2` on the second declaration of one name, `handle~2/if#0/then`.
Match places across readings by `at`; line numbers move with every edit. A
file the story cannot place has its path alone as `at`.

The whole answer, its header and key included, is under 5,000 characters. It is
drawn at the finest level that fits — every step, then steps with other
workspace packages passed through, then declarations, files, packages — and the
header names the level and how long the answer would be one level down. What
was said before the first step gives way first, counted as `» and 12 more
lines`. When even the coarsest level does not fit, it is cut, and ends in `…
and 40 more files`. `--whole` prints every step and the lines cut before the
first one, at any length. `--format json` is drawn at the same level and is
never cut. A short test comes back step by step, with a key for the marks and
each step's branches and loops drawn as the code nests them:

```text
  1  Cart/removeItem  cart.ts:13-23
       if 14  then ✗  else ×1
  2  Cart/removeItem/filter.arg0  cart.ts:17 ×3
     steps 3-5 ran 2 times in all:
  3    Cart/removeItem  cart.ts:13-23
         if 14  then ✗
         for 18 ×2
  4    applyTier  price.ts:6-9 ×2
         if 7  then ×1  else ×1
  5    formatPrice  format.ts:14-18 ×2
  6  Cart/removeItem  cart.ts:13-23
       if 14  then ✗
  7  Cart/notify  cart.ts:25-27
```

A long one opens coarser, and the header prints how to go finer:

```text
  drawn by declarations: by every step it would be 11712 characters, and a story is kept under 5000;
  narrow it with --in <file>, --package <name> or --around <step>, or read every step with --whole
```

Narrow to the part you need, and the level is picked again inside it:

```bash
variance story --name "cart > removes the last item" --in src/price.ts      # the steps through this file, one either side
variance story --name "cart > removes the last item" --package @acme/ui  # the steps through a package, opened
variance story --name "cart > removes the last item" --around 6          # three steps either side of step 6
variance story --name "cart > removes the last item" --whole             # every step, however long
```

A test with a document keeps each change it made to the page as a line of its
own, `dom + div role="dialog" "Confirm" in Dialog at commit 2`, and the steps
print only the count, `» page +1 −0 nodes, 0 attributes, 0 text`. Ask when
something appeared or went by what its line holds, a role, an id, a name or a
text, matched as whole words, so `Item C3` is not `Item C30`:

```bash
variance story --name "cart > removes the last item" --page 'Item C3'    # one row per change that holds it
```

```text
  1 of 2004 changes to the page holds `Item C3`; open a step with --around <step>
  disappeared  step 6  line 14  − li id="c3" "Item C3"
```

Each row is appeared, disappeared or changed, with its step, test line and
the React commit that wrote it when `@variance-authority/react/story` is set
up. The answer stays one row per match however large the page; past 50 it says
how many more to narrow. A search that finds nothing says how many changes it
read, and that it may be incomplete when the page outgrew the story's share.
What a field holds is never written, nor anything inside a `textarea`, a
`select` or a `contenteditable` region.

To find work the code does again, ask for the loops whose every round made some
of the same visits. A function written in a call, such as `map.arg0`, is read the
same way; one handed over by name, as in `map(price)`, is not listed, and neither
is a loop in the test file itself:

```bash
variance story --name "prices three items" --repeats    # one row per loop, the most made again first
```

```text
  again 6000  3 rounds, 3000 visits the same in each, of 3002-3032  src/cart.ts:40-46  Cart/priceAll, for
  again    8  5 rounds,    2 visits the same in each, of 2          src/cart.ts:48     Cart/priceAll/map.arg0
```

A visit is one entry into a function, a branch or a loop body. The first row
says three rounds each made the same 3000 visits, so 6000 came after the first
round had made them; `of` is the fewest and the most visits a round made, the
last round left out, because the story does not hold where it ended. The rows
are one run of the function, the one that repeated most.

A round runs until the next one begins, so check whose work a row holds: the loop
of a generator is counted with its caller's work, a stored callback such as an
event listener with whatever ran between two calls of it, and a function that
calls itself, or whose async calls overlap, can have rounds of two calls read as
one.

- A row is a place to read, not a defect. The same visits are not the same
  input: a loop that does one thing for each of ten suites is listed too. Open
  the line and ask whether the work depends on the item. Where it does not, it
  can go before the loop; where it does, look for one call that takes all the
  items.
- It counts work and gives no time. Before you say a change is faster,
  [measure it](make-it-faster.md).
- Record a test that gives the loop two or three items. That is enough to show
  a repeat, and a large input fills the recording up.
- A visit is not a cost: one that reads a file weighs as much as one that adds
  two numbers. Work inside a library that is not instrumented makes no visits,
  so a loop that only calls one is not listed. Neither is work two callers each
  do once, so an empty answer does not say nothing was done twice.
- To see what a round ran, read the steps through the loop's file with `--in`.

To find work that grows faster than its input, record tests that hand the code
lists of different lengths and ask across them. It reads the newest story of
every case the flags match, or of every case:

```bash
variance story --file src/cart.test.ts --growth    # the 20 functions furthest beyond their list, a row each
```

```text
  beyond 72  12 items 144 visits,  6 items 36 visits  src/cart.ts:12-16  clashes
      `offers` of 12 items in src/cart.test.ts > checks twelve offers
      `offers` of 6 items in src/cart.test.ts > checks six offers
```

One call handed 6 items visited lines 12-16 36 times, 6 for each item. At that
rate 12 items make 72 visits; the call made 144, so 72 are beyond the list.
Functions past the twentieth are counted, in JSON too: narrow with `--file` to
see them. `--growth` takes one `--name`, not several.

Record the stories `--growth` reads with `VARIANCE_AUTHORITY_STORY_PAGE=off`
beside `VARIANCE_AUTHORITY_STORY=1`: the page watch's reads of a document in
Node, such as jsdom 26, can slow a test's own inserts, which `--growth` then
reads as time the code spent. Off, the story keeps no `dom` or `page` lines.

A slope measured in a DOM that runs in Node can be the DOM's own cost, not
the code's. Known ones:

- jsdom 26 and older rebuild a `childNodes` or `children` list on every insert
  into its node once anything has read that list; a test that appends rows to
  such a node is quadratic, recorded or not. jsdom 31 does not.
- happy-dom finds `nextSibling` and `previousSibling` by searching the parent's
  children, so walking a wide parent's children by sibling, or with a
  `TreeWalker`, is quadratic.

Before a row from such a run becomes a change, time the same work in a browser
or on a jsdom without the cost; where only the DOM is slow, the fix is the
DOM's.

- A row is a place to read, not a defect. The longer list can hold bigger items:
  code that visits each row of each record is listed though its work is its
  input. Open the line and ask what it goes over.
- `beyond` of a few visits can be chance. Where no test hands the function a long
  list, write a run that does, several times longer, and ask again.
- Counts are not time. Before you change a row, time the function at the sizes
  real use has, as [from a repeat to a faster program](make-it-faster.md) says.
- A call a function makes of itself counts in the outer call too, where the story
  shows the outer call going on after it; otherwise the two read as calls one
  after the other. A callback written in the call with no name of its own, such
  as `on('change', () => …)`, counts for that call while it runs, and for none
  once it has returned.
- It sees the longest array handed to the function, not a `Map`, a `Set` or a
  string, and a list inside an object only where a guard of the function checks
  it, so an empty answer does not say nothing grows. A called function's work is
  in its own row, and so is a named callback's; a callback with no name is in the
  row of the function it is written in.
- The last lines count what was not read: functions seen at one length only,
  files changed between stories (record the older tests again), files the
  recording holds no functions for, calls handed more than the 240 characters a
  note holds, and stories that lost some of what their test ran or said.
- Synchronous JavaScript tests in Node record region counts and direct array
  observations as they run. The detectors can use those counts after the
  route or its notes fill. Keep each size in its own test when a single
  function receives many array lengths. Callback work uses the ordered
  calls. Hidden timing needs the whole route for each size it reads.
- A test that builds its input from a number hands no list. Then the tests
  that start on one line, such as those a loop or `it.each` writes, are one
  family; across three of their stories or more, the growth that the regions no
  growing region is around share most is the size, and a region rising at 1.5
  powers of it or faster is a `slope` row: `slope 2.00  src/pairs.js:6  pairs
  for#1/body/for#0/body`. The size is the smallest run's multiple, not an item
  count. A family with fewer than three stories, sizes spanning less than four
  times, stories that could not place the same files, or two unrelated growths
  shared alike has no size, and is counted.

To find a caller that calls one function once for each item, where that
function goes over every item, ask over one test whose loop makes the call eight
times or more, or one test recorded at three sizes or more, with the same flags
as `--growth`:

```bash
variance story --file src/cart.test.ts --amplifiers   # the first 20 rows
```

```text
  beyond 308  4-16 calls each run  4-16 visits each call  in 3 stories  quadratic  growing in 2 stories
      src/cart.ts:4-8 Cart/addAll
        calls src/cart.ts:10-15 Cart/add
      growing in src/cart.test.ts > adds 16 items
      growing in src/cart.test.ts > adds 8 items
      16 calls each run, 16 visits each call in src/cart.test.ts > adds 16 items
```

A row is a caller and a function it calls, marked rows first, then ordered by
`beyond`, an estimate of the visits of every call past the first: the calls past
one in each run of the caller that called it, times the mean visits each call
made. `calls each run` and `visits each call` come from one run in each story.
Among runs that called more than once, the reader takes the one that made the
most visits. If every run called once, it takes the dearest one. When
overlapping calls leave no usable run, these figures are unavailable.
A mark claims visits grow faster than calls. Two marks: `quadratic` where
one test (its first line that ran, so one `it.each` is one test) runs the row at
three call counts or more, the most at least four times the fewest, a call's
median cost ranks with the count of calls (cases handing in different inputs
jump, not climb), and its visits each run rise against its calls each run with a
log-log slope of 1.5 or more, where linear work reads near 1; and `growing`
where, within one run of the caller with eight calls or more on the row, the
calls cost more the later they come, ranked with their order, the last quarter
at least twice the first, and climbing as a ramp rather than one step (a branch
or a flush that starts partway is a step); `growing in` names those stories. A
`quadratic` row's work grows with the square of the size. A `growing` row's may
not: later calls handed larger inputs grow too, as a caller run over larger
tables one after another does. The other cases under a row are where it did the
most: read those first.

A row `driven by the runner` passes the `quadratic` comparison with `the runner`
as its caller. Read who made the calls. The test's own loop, as in a benchmark
that updates one store n times: the work is quadratic if the application calls
as often on one input; if the test builds a new input for each call, no call
pays for the others, and the callee's own growth is a separate question. A
library the run did not instrument, such as a framework rendering n rows: the
application's work is quadratic already. Where the row is also `growing`, the
calls share state.

A row marked `unproven` is a lead, not a mark: across three stories or more of
different tests, its calls each run span at least twice, a call's median cost
ranks with them, and the visits rise with a slope of 1.5 or more, but no one
test runs it at three sizes. Its `scale` lines name one or two tests, each of a
different test, most calls first, with the first line of each that ran. To
settle it, run one of them at three sizes or more, for example
`it.each([n, 2 * n, 4 * n])` over the input that drives the calls, record only
that test (under `VARIANCE_AUTHORITY_STORY=1`, with the runner's own filter as
above), and read `--amplifiers` again: the row comes back `quadratic` or plain.
The scaled test is an experiment: keep it only if it then guards the fix, and
write it as the suite writes its tests. A row that is marked, or that ordinary
runs already reach at three sizes of one test, has no `scale` line.

- A test file the run did not instrument is not a caller: what it calls is
  called by `the runner`, and a loop in the test is that row's calls. A row of
  the runner is never `quadratic` or `unproven`; it can be `driven by the
  runner`, or `growing`, where a call costs more for the calls before it.
- A call whose recorded return can be matched to its entry is nested as it ran. A
  call that threw, or of an unnamed, async or generator function, or one that
  returned with a `finally` block or iterator cleanup still to run, has none:
  it counts as returned once another function runs and the story comes back
  neither to it nor, before its caller goes on, to a callback written in it, so
  a call made after it may be counted for it or for a caller below, and the row
  names that function: `through` it `or directly`, so read both. The reader also
  infers where a recursion went on when a return could belong to either call.
- When a synchronous JavaScript test in Node fills its route, the amplifier
  reads the caller runs the recorder completed for size comparisons. A
  missing return can leave a run unmeasured. The output counts stories with
  omitted runs and still reads their complete runs. If too many calls remain open, the recorder keeps
  region counts and stops placing calls for that case. The recorder also keeps
  the order of up to 256 calls in a caller activation for the `growing` mark.
- Two sizes are never `quadratic` or `driven by the runner`, fewer than eight
  calls in one run of the caller never `growing`. A story `--amplifiers` reports as incomplete,
  a story with another test's work in the middle, and a story with
  unresolved source supply no evidence for marks. Neither does a run of
  the caller whose calls overlapped, where an await returned
  into one call while another was still waiting, as under `Promise.all` or
  `pLimit`. Calls awaited one after another keep their cost.
  Different tests are not sizes: `quadratic` compares one test's sizes alone,
  and `growing` reads one run. `--growth` reads a call's visits from the same
  walk.
  It gives counts, not times: [measure](make-it-faster.md) before you change it.

The answer prints a key for its marks. What the key leaves out:

- `✗` is a branch the test ran nowhere, before the test or during it: this test
  does not check that code, and `then ×6  else ✗` is a condition that was true
  every time. A function not on the route never ran. Straight-line code, and
  code that only continues past an `if` or a loop, is not listed: whether a test
  runs one line is `covering`'s question.
- A `switch` names its cases by line, a `try` its `catch` and `finally`.
- `before the test` is the code the runner ran outside the test just before
  it, such as code a `beforeEach` called. What the test's own `afterEach`
  called closes its story, under the hook's line.
  Test files are not recorded by default, so the hook itself is not a step.
- `» text` under a step is a line the code emitted at that step: a `console`
  line as `console.log …`, an Eyes entry as `eyes …` with a query's arguments
  and what it found, a `vae` announcement as `vae …`. `» handed a=1, b=ref2
  Object` is what the function was bound to on entry, `» gave total=12` and
  `» threw parse=RangeError 'no *'` a primitive its own `return` gave and what
  its own `throw` threw, once a test for each value, a callback under the
  name the walk gives it (`gave f/map.arg0=2`) and an `async` function's
  `return p` of a promise not at all, where `return await p` is said, and
  `» holds …` what a
  module's top level declared: at its step when the test loaded it, in the
  header for every test that goes through it when it loaded with the file. One ref is one object everywhere in
  the run: the same ref at two steps is the same value handed on. Lines
  emitted before the first step are in the header.
- In a Chromium page, `» first paint`, `» largest paint: h1.title`, `» held a
  frame (121 ms)` and `» layout moved 0.25` are what the browser reported of
  its frames, after the step running when it happened; one delivered after
  that line was read lands on the next line. `--compare` leaves them out.
- `loaded N files` is modules loaded one inside another. `… steps 1-2 left out`
  is what this part leaves out; ask `--around` a step at its edge to read
  further.

## Compare readings

```bash
variance story --name "saves the total it charges" --compare outcome   # passed against threw
variance story --name "saves the total it charges" --compare last      # newest against the one before
variance story --name "saves the total it charges" --compare 1,flag-on # two labels, or more
variance story --name "charges" --name "charges as mike" --name "charges with the flag off"   # cases against each other
```

```text
compare  src/checkout.test.ts > saves the total it charges
  passed (4 readings) against threw (6 readings, every one threw)

  only when it passed, on every reading:
    went into  checkout  src/checkout.ts:10-16, the else of the if on 13
    said       » console.log charged 450, saved 450

  only when it threw, on every reading:
    went into  checkout  src/checkout.ts:10-16, the then of the if on 13
    said       » console.log charged 450, saved 500

  in the opposite order when it passed and when it threw, on every reading:
    applyTier  src/price.ts:6-9
      before » console.log saving when it passed, after it when it threw

  left out, because they differ between readings of one side as well: 1 place, 4 lines said, 37 pairs in changing order
```

- A listed difference is true of every reading on one side and of no reading
  on the other. That is the lead: open the place it names.
- The last line counts what differs between readings of one side too. It is
  not the cause; do not read it as one, and do not report the order changing
  between runs as a flake.
- *nothing to compare it with* means a side holds no reading: the route
  printed is the newest reading of the other, and the line names the side that
  is missing. Record that side before you compare.
- *left out of the comparison* names files the readings ran at a text whose
  regions the record cannot name, beside another text. Nothing in those files
  is listed, either way: the rest of the comparison still holds.
- *one reading on a side* means the comparison cannot separate the side from the
  run. `last` always prints it. Record the test again under each side before you
  conclude.
- *nothing separates the sides* means the difference is in a value no line
  prints, or in code that is not instrumented. Add a `console.log` of the value
  you suspect in the code under test, not in the test, record both sides again,
  and compare again.
- *cannot tell* means nothing separates the sides in what was compared, and a
  file was left out or a story is incomplete. The difference may be there.

### Every case of a run

Labels with no `--name` compare every case that has a reading under each.
`--file` and `--project` narrow it. To see what a change does under tests that
stay green, record the test files as they are, then with the changed files
served at their base text by `variance janus`:

```bash
VARIANCE_AUTHORITY_STORY=head yarn vitest run src/pay.test.ts
VARIANCE_AUTHORITY_STORY=base variance janus --since origin/main --file src/pay.ts -- yarn vitest run src/pay.test.ts
variance story --compare head,base
```

```text
compare  4 cases with a reading under head and base
  2 parted, nothing separates 1, cannot tell 1
  one reading on a side in 4 cases: what differs there may be a run that went another way, not the side

  cannot tell, because nothing separates the sides in what was compared:
    1 case left out src/pay.ts, run at a text whose regions the record cannot name

  2 cases, none threw
    only under head: said » handed rate=2, total=10
    only under base: said » handed rate=1, total=10
    variance story --file src/pay.test.ts --name charges --compare head,base
```

- An entry is the cases whose first listed difference is the same. Its last
  line opens one of them, with everything that separates its sides.
- *none threw* means no assertion reacted to the difference in those cases.
  Whether one should have is yours to judge. *the end of 1 not seen* means the
  recorder did not see how that case ended, so it may have thrown.
- *cannot tell* is not *nothing separates*: a file was left out, or the story is
  incomplete, and the difference may be there.
- *an incomplete story* under an entry means a side lost part of its run, so what
  it lacks may have run. Read that case before you act on the entry.
- After you edit the code, record under a new label. A label keeps its earlier
  readings, and what differs among them is left out.
- *no reading under* counts cases one label ran and the other did not. They are
  not compared.
- With *one reading on a side*, record both labels again before you act on an
  entry: a time or a random value parts every case that is handed one.
- An app Rspack builds through `testSelectionRule`, such as an Rsbuild app or a
  Storybook preview, is not served by `janus`, so it has no base side to record
  this way.

The step before another is where the test came from, not always its caller.
The recording keeps which code ran, not calls and returns, so no step names a
parent; the step numbers are what join two parts you read.

The route is a map. It does not give the order of every visit inside a step or
how each pass of a loop differed; use a debugger for that. `--repeats` says what
the passes had in common. What the route could
not show, it names in the header:

- *drawn as the file alone* — the recording does not have that file's
  functions as the test ran them: the file changed since, or was never
  recorded. The route still shows each step in it, without its functions.
- *the recording filled up* — the visits after the limit are not on the route.
- *another test's work ran in the middle of this one* — under a runner that
  tracks tests through async context, that work is left out.
- *the test threw or rejected* — the route ends where it stopped.
- *a page the test ran in was gone before what it ran there was read* — a page
  closed or replaced mid-statement; what it ran since the statement before is
  not on the route.
- *ran in N page documents* — the route says where it moves into each. A ref is
  its own document's, and what two documents did within one test line is in the
  order it reached the runner, so `--compare` counts no order between them.
  A top document that replaced one of the same origin opens on a note naming
  the navigation: `page navigated <address>`, or `page reloaded <address>`
  where the browser reports a reload; the address drops its query and
  fragment. A
  navigation to another origin carries no tape across, so it is not named.

A story covers the test's own process under Vitest, Jest, Rstest and a runner
recorded through `@variance-authority/sense/runner`, and the
page under Playwright, Storybook's collector and Vitest and Rstest browser mode. Code the test calls in another
process, such as a server, is not on it; under Playwright, each line says what it sent there
(`sent GET /api/price`), each answer with its status, and what was still out at
its end, by method and path alone.
