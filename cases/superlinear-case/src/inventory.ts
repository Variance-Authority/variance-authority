import type { Labelled } from './score.js';

/** One case: a problem as it was found and measured, its scenario, and the places a detector may mark. */
export interface Case extends Labelled {
  /** The file under `fixture/scenarios/`, without `.test.js`. Its tests are named `n <size>`. */
  readonly scenario: string;
  /**
   * How the visits of the whole test grow over its last doublings: `flat` has no slope, `linear` reads 1, and
   * `superlinear` above it. The whole test's, not the target's: a test that loops n times over n lines reads
   * `superlinear` though each call is linear.
   */
  readonly slope: 'flat' | 'linear' | 'superlinear';
  /** What the user saw, in a sentence. */
  readonly problem: string;
  /** What grows with what, or why nothing does. */
  readonly mechanism: string;
  /** The code the scenario runs: a commit or a package version before the fix. */
  readonly before: string;
  /** Where it was measured, the sizes and the times, before and after, from its source. */
  readonly measured: string;
  /** The change that fixed it, as a pattern. Absent where nothing needed fixing, or nothing has yet. */
  readonly fix?: string;
  /** The pull request or issue that holds the measurement. */
  readonly source: string;
}

const none = { growth: [], 'growth:hidden': [], repeats: [], 'amplifiers:quadratic': [], 'amplifiers:growing': [] } as const;
const dispatchFixture = {
  before: 'A model of the subscription checks in the React Redux cost-model harness.',
  source: 'reduxjs/react-redux-benchmarks#46',
};
const linearDispatchFixture = {
  ...dispatchFixture,
  slope: 'linear',
  problem: 'None. The checks grow linearly in the input that varies.',
  measured: 'Exact per-dispatch counts at sizes 16, 32, 64 and 128.',
  labels: [],
  marks: none,
} as const;

/**
 * The cases. A label's `callee` is the end of a function's name as a story spells it. `real` is the one truth
 * every signal is scored against: the work at that place grows faster than the scenario's size, confirmed
 * by the visits of the stories at doubling sizes or by timing outside the recorder.
 */
export const INVENTORY: readonly Case[] = [
  {
    id: 'jsdom-tags',
    scenario: 'jsdom-tags',
    slope: 'superlinear',
    problem: 'Appending n elements and reading a live `getElementsByTagName` list after each takes n² steps.',
    mechanism: 'A stale HTMLCollection rebuilds its whole list on every read: n reads × n descendants.',
    before: 'jsdom 31.3.0',
    measured: 'Timed here, n 1,600 → 3,200: 72.6 → 225.4 ms (slope 1.63). Fork PR, the same pattern on childNodes: see jsdom-child-nodes.',
    source: 'thearnica/jsdom#1',
    labels: [
      { id: 'update', callee: 'HTMLCollection-impl.js/HTMLCollectionImpl/_update', real: true },
      { id: 'walk', callee: 'dom-tree.js/descendantsToArray', real: true },
    ],
    marks: { ...none, 'amplifiers:growing': ['update'], repeats: ['walk'] },
  },
  {
    id: 'jsdom-child-nodes',
    scenario: 'jsdom-child-nodes',
    slope: 'superlinear',
    problem: 'Appending n children and reading `childNodes.length` after each takes n² steps.',
    mechanism: 'The `childNodes` getter refreshes a stale NodeList by rebuilding it from the child list on every access.',
    before: 'jsdom 31.3.0 (fork base 9ee247c0)',
    measured: 'Median of 7, Node 26, M4 Max: n 1,600 29.4 → 1.4 ms; n 6,400 427.5 → 3.6 ms. Timed here: slope 1.0 under 1,600, 2.0–2.3 above.',
    fix: 'Answer `length` from the count the node already keeps; rebuild only for an indexed read.',
    source: 'thearnica/jsdom#1',
    labels: [
      { id: 'update', callee: 'NodeList-impl.js/NodeListImpl/_update', real: true },
      { id: 'walk', callee: 'dom-tree.js/childrenToArray', real: true },
    ],
    marks: { ...none, 'amplifiers:growing': ['update'], repeats: ['walk'] },
  },
  {
    id: 'role-depth',
    scenario: 'role-depth',
    slope: 'superlinear',
    problem: 'A `getByRole` that finds nothing, on a tree n levels deep, takes n² steps; so does parsing the tree.',
    mechanism:
      'The error lists every element\'s roles and checks each element\'s ancestors again for inaccessibility: n elements × n ancestors. ' +
      'Printing each element\'s outerHTML serialises its subtree. jsdom\'s parser pays per insertion for the depth it inserts at.',
    before: '@testing-library/dom 10.4.2 (fork base 6049cc0b) on jsdom 31.3.0',
    measured:
      'Fork PR, 200 rows of span and button, not found: 5 levels 18.9 → 6.8 ms, 20 levels 26.7 → 7.9 ms. Timed here, depth 400 → 800: ' +
      'isInaccessible over every element 147.7 → 646.3 ms (2.13), the whole getByRole 216.9 → 1,289.2 ms (2.57), JSDOM parse 18.2 → 80.8 ms (2.15), outerHTML of each element 10.7 → 42.4 ms (1.98).',
    fix: 'Cache `isSubtreeInaccessible` per query, and walk `querySelectorAll(\'*\')` once into one list per role. The parse and outerHTML costs are unfixed.',
    source: 'thearnica/dom-testing-library#1',
    labels: [
      { id: 'ancestors', caller: 'getRoles', callee: 'isInaccessible', real: true },
      { id: 'parse', caller: 'HTMLDocumentParser/pump', callee: 'NodeImpl/_preInsert', real: true },
      { id: 'parse-adapter', caller: 'HTMLDocumentParser/pump', callee: 'JSDOMParse5Adapter/insertBefore', real: true },
      { id: 'parse-insert', caller: 'HTMLDocumentParser/pump', callee: 'NodeImpl/_insert', real: true },
      { id: 'serialise', caller: 'Element/outerHTML', callee: 'dom-tree.js/childrenToArray', real: true },
      { id: 'selectors', caller: 'getImplicitAriaRoles', callee: 'selectors.js/parseSelectors', real: false, class: 'calls each run flat' },
      { id: 'style', caller: 'getResolvedValue', callee: 'resolve.js/getComputedValue', real: false, class: 'calls each run flat' },
      { id: 'flatten', callee: 'getRoles/reduce.arg0', real: false, class: 'top of the ranking by volume, linear in visits' },
    ],
    marks: { ...none, 'amplifiers:quadratic': ['parse'], 'amplifiers:growing': ['ancestors', 'parse', 'parse-adapter', 'parse-insert'], repeats: ['flatten'] },
  },
  {
    id: 'role-rows',
    scenario: 'role-rows',
    slope: 'linear',
    problem: '`getByRole` on n rows, found or not, was twice as slow as it needed to be: linear waste, not growth.',
    mechanism: 'Every element without a `role` was matched against all 113 role selectors, though at most 20 share its tag.',
    before: '@testing-library/dom 10.4.2 (fork base 6049cc0b) on jsdom 31.3.0',
    measured: 'Fork PR, 800 rows: getByRole(button, {name}) 16.6 → 8.4 ms; not found 124.6 → 58.0 ms. Timed here, not found, 1,600 → 3,200 rows: 122.8 → 266.4 ms (1.12).',
    fix: 'Group the role selectors by element name once, and look them up by `localName`.',
    source: 'thearnica/dom-testing-library#1',
    labels: [
      { id: 'selectors', caller: 'getImplicitAriaRoles', callee: 'selectors.js/parseSelectors', real: false, class: 'calls each run flat' },
      { id: 'print', caller: 'printChildren', callee: 'printChildren/map.arg0', real: false, class: 'calls each run flat' },
      { id: 'labels', caller: 'getLabelAssociations', callee: 'dom-tree.js/nextAfterSubtree', real: false, class: 'calls each run flat' },
      { id: 'style', caller: 'getResolvedValue', callee: 'resolve.js/getComputedValue', real: false, class: 'calls each run flat' },
    ],
    marks: none,
  },
  {
    id: 'page-append-jsdom-26',
    scenario: 'page-append-jsdom-26',
    slope: 'linear',
    problem: 'Recorded with stories, appending rows to a list on a jsdom 26 page turned quadratic: 15 → 205 ms at 500 → 4,000 rows, where unrecorded it stays linear.',
    mechanism:
      'The story page watch read each added node\'s `childNodes` to name it. Up to jsdom 26, a node that has handed out that live list ' +
      'rebuilds it on every later insert, so the recorder made each row cost the rows before it. The scenario\'s own clock asserts it stays linear.',
    before: 'The story page watch before #2905, on jsdom 26.1.0, the version `jest-environment-jsdom` 30 ships',
    measured:
      'Timed here, recorded, 500 → 4,000 rows: 15.3 → 205.2 ms before the fix; 2,000 → 16,000 rows: 33.6 → 176.7 ms after it, 13.8 → 77.9 ms unrecorded. ' +
      'The React create workload of aidenybai/react PR 1, on its fixed code, was marked `growth:hidden` three times for the same reason.',
    fix: 'The watch walks a node\'s children by `firstChild` and `nextSibling`, and reads the page through no live collection.',
    source: '#2905',
    labels: [],
    marks: none,
  },
  {
    id: 'page-append-jsdom',
    scenario: 'page-append-jsdom',
    slope: 'linear',
    problem: 'None: the same appends on the jsdom the inventory runs, which rebuilds a live list only when it is read.',
    mechanism: 'The scenario of `page-append-jsdom-26` on jsdom 31, so each page environment the recorder runs under is held to the same clock.',
    before: 'jsdom 31.3.0',
    measured: 'Timed here, unrecorded, 2,000 → 16,000 rows: about 8 → 30 ms.',
    source: '#2905',
    labels: [],
    marks: none,
  },
  {
    id: 'immer-integer-keys',
    scenario: 'immer-integer-keys',
    slope: 'linear',
    problem: 'Editing one entity of a record keyed by numeric ids, after a few other object shapes, cost 60–200× more than it should.',
    mechanism: 'A V8 slow path: copying integer-keyed objects after the shape cache had seen other shapes. Linear in n, a constant factor; visit counts cannot see it.',
    before: 'immer 11.2.15 (fork base f7ed8c8f)',
    measured: 'Fork PR: 1,000 ids after ten shapes 67 → 1.07 µs; 10,000 ids 730 → 3.53 µs. Timed here, 8,000 → 16,000 ids: 0.75 → 1.79 ms (1.26).',
    fix: 'Copy a record whose integer keys the recipe touched through `Object.assign` instead of a spread.',
    source: 'theKashey/immer#1',
    labels: [],
    marks: none,
  },
  {
    id: 'spread-reducer',
    scenario: 'spread-reducer',
    slope: 'linear',
    problem: 'Gathering n pairs into one object with a reducer that spreads its accumulator takes time that grows with n², while its visits grow with n.',
    mechanism: 'Each round is one call of the reducer, and each spread copies every key the rounds before it added: the copying runs in the engine, where no probe is.',
    before: 'the form Variance-Authority/variance-authority#2759 names; not code of this repository',
    measured: 'Timed here, median of 7, Node 26, M4 Max: n 200 0.50 ms, 400 2.8, 800 15, 1,600 120 (slope above 2 past 400: V8 copies a dictionary-mode object).',
    fix: 'Write into one accumulator (`acc[key] = value; return acc`), or build the object once with `Object.fromEntries`.',
    source: 'Variance-Authority/variance-authority#2759',
    labels: [{ id: 'round', callee: 'spread-reducer.js#byKey/reduce.arg0', real: true }],
    marks: { ...none, 'growth:hidden': ['round'] },
  },
  {
    id: 'stream-lines',
    scenario: 'stream-lines',
    slope: 'linear',
    problem: 'Finding the first record of a JSONL transcript whose first line spans many 8 KiB reads took time that grows with the square of the reads, while its visits grow with them.',
    mechanism: 'Each read appends its text to what is left since the last newline and splits all of it again: the splitting runs in the engine, where no probe is. A known miss of the growth signals: the scan stops at 1 MiB, so the sizes reach 15 to 120 reads, 8 times, and a fixed cost a read holds the time a round flat until 64; its time in all rises with a slope near 1.4, under the square `growth:hidden` reads.',
    before: 'the form code-yeongyu/oh-my-openagent#17169 fixed, `scanForCwd` at 8ecab92b2^1; not its code',
    measured: 'Field, under Vitest, n 16 / 32 / 64 / 128 reads: 0.118 / 0.243 / 0.801 / 3.590 ms before the fix, 0.061 / 0.105 / 0.247 / 0.117 after. Recorded, largest first: 0.36 / 0.62 / 1.46 / 6.77 ms at 16 / 32 / 64 / 120 (slope 1.4).',
    fix: 'Keep the fragments since the last newline and join them once a newline arrives.',
    source: 'code-yeongyu/oh-my-openagent#17169',
    labels: [{ id: 'scan', callee: 'stream-lines.js#firstField', real: true }],
    marks: { ...none, repeats: ['scan'] },
  },
  {
    id: 'pieces-of',
    scenario: 'pieces-of',
    slope: 'superlinear',
    problem: 'Composing stories for a report compared every story with every other holder of each of its renderings.',
    mechanism: 'For each subject, for each of its keys, every holder of that key: n subjects sharing keys cost n².',
    before: '5c07d3e48^1',
    measured: 'PR 2693: stories 1,000 38 → 7 ms; 2,000 171 → 14; 4,000 748 → 30; 8,000 3,266 → 59 ms.',
    fix: 'Follow only the rarest keys: a holder of nine tenths must hold one of them.',
    source: 'Variance-Authority/variance-authority#2693',
    labels: [{ id: 'pieces', callee: 'piecesOf', real: true }],
    marks: { ...none, growth: ['pieces'], repeats: ['pieces'] },
  },
  {
    id: 'pieces-of-after',
    scenario: 'pieces-of-after',
    slope: 'linear',
    problem: 'The same suite against the fixed code: nothing grows faster than the subjects.',
    mechanism: 'Each subject follows its few unique keys; the shared ones are skipped.',
    before: '5c07d3e48',
    measured: 'Visits 805/1,605/3,205/6,405 at n 10–80 (slope 1.00).',
    source: 'Variance-Authority/variance-authority#2693',
    labels: [{ id: 'pieces', callee: 'piecesOf', real: false, class: 'linear with a fixed term, read from two sizes' }],
    marks: { ...none, growth: ['pieces'] },
  },
  {
    id: 'near-tests',
    scenario: 'near-tests',
    slope: 'superlinear',
    problem: 'A review of many changed files read the whole coverage record once per file.',
    mechanism: 'files × record: with n files and a record of n² rows, n³.',
    before: '394f461db^1',
    measured: 'PR 2678: 130 changed files, 13.42–26.73 s → 5.57–9.51 s.',
    fix: 'Ask for every file at once, reading the record once.',
    source: 'Variance-Authority/variance-authority#2678',
    labels: [
      { id: 'distance', caller: 'nearTests', callee: 'distanceToSource', real: true },
      { id: 'near', callee: 'nearTests', real: true },
      { id: 'filter', callee: 'nearTests/filter.arg0', real: true },
    ],
    marks: { ...none, growth: ['filter'], 'amplifiers:quadratic': ['distance'], repeats: ['near'] },
  },
  {
    id: 'case-landing',
    scenario: 'case-landing',
    slope: 'superlinear',
    problem: 'Landing S shards into one record took longer for each shard than the one before.',
    mechanism: 'Each landing re-parses, re-spells and re-merges every case landed before it: shards × cases so far.',
    before: '165d3102a',
    measured: 'Issue 2728: 32 → 256 shards of 20 cases, 96.8 → 1,662.9 ms (1.33; the last step ≈ 2.1).',
    source: 'Variance-Authority/variance-authority#2728',
    labels: [
      { id: 'lay', caller: 'landCases', callee: 'layCases', real: true },
      { id: 'spell', caller: 'landCases', callee: 'spelledLast', real: true },
      { id: 'land', callee: 'landCases', real: true },
    ],
    marks: { ...none, 'amplifiers:quadratic': ['lay', 'spell'], 'amplifiers:growing': ['lay', 'spell'], repeats: ['land'] },
  },
  {
    id: 'blocks-around',
    scenario: 'blocks-around',
    slope: 'superlinear',
    problem: 'Charging a whole-file edit to the blocks around it scanned every block for every line.',
    mechanism: 'lines × blocks. The memoised view the caller reads through is linear.',
    before: '165d3102a',
    measured: 'Issue 2729: 1,000 regions ≈ 60 ms, 4,000 regions 944.6 ms (≈16× for 4×).',
    source: 'Variance-Authority/variance-authority#2729',
    labels: [
      { id: 'charge', caller: 'blocksAround', callee: 'chargeLine', real: true },
      { id: 'around', callee: 'blocksAround', real: true },
      { id: 'memo', caller: 'chargeLines', callee: 'all', real: false, class: 'memoised callee' },
    ],
    marks: { ...none, 'amplifiers:quadratic': ['charge'], repeats: ['around'] },
  },
  {
    id: 'sessions-against',
    scenario: 'sessions-against',
    slope: 'superlinear',
    problem: 'Reading a session against a file filtered every block of the module for every function.',
    mechanism: 'functions × blocks, and functions × functions for the ones gone. The line lookups beside them are linear and a binary search.',
    before: '165d3102a',
    measured: 'Issue 2730: 4,000 functions in one file 156 ms; ≈16× for 4×.',
    source: 'Variance-Authority/variance-authority#2730',
    labels: [
      { id: 'filter', callee: 'sessionsAgainst/map.arg0/filter.arg0', real: true },
      { id: 'each', callee: 'sessionsAgainst/map.arg0', real: true },
      { id: 'lines', caller: 'sessionsAgainst', callee: 'sourceLines', real: false, class: 'called once, linear' },
      { id: 'search', caller: 'sessionsAgainst', callee: 'lineOfStart', real: false, class: 'binary search' },
    ],
    marks: { ...none, growth: ['filter'], repeats: ['each'] },
  },
  {
    id: 'grow-candidates',
    scenario: 'grow-candidates',
    slope: 'superlinear',
    problem: 'Building the candidates for a guard that compares one parameter with k literals took k² steps.',
    mechanism: 'Each literal runs `find` and `findIndex` over the candidates so far.',
    before: '165d3102a',
    measured: 'Issue 2731: 1,000 → 8,000 literals, 0.89 → 122 ms (≈137× for 8×).',
    source: 'Variance-Authority/variance-authority#2731',
    labels: [
      { id: 'add', caller: 'candidates', callee: 'candidates/add', real: true },
      { id: 'find', callee: 'candidates/find.arg0', real: true },
      { id: 'candidates', callee: 'candidates', real: true },
    ],
    marks: { ...none, growth: ['find'], 'amplifiers:quadratic': ['add'], 'amplifiers:growing': ['add'], repeats: ['candidates'] },
  },
  {
    id: 'carry-namer',
    scenario: 'carry-namer',
    slope: 'superlinear',
    problem: 'Naming every block of a walk over R regions took R² steps.',
    mechanism: 'For each block, `findIndex` over the regions, then `labelOf` rebuilds a map and filters every region.',
    before: '165d3102a',
    measured: 'Issue 2732: 76 → 1,201 regions, 0.27 → 60.6 ms.',
    source: 'Variance-Authority/variance-authority#2732',
    labels: [
      { id: 'label', caller: 'held', callee: 'labelOf', real: true },
      { id: 'name', caller: 'held', callee: 'namer/anon#0', real: true },
      { id: 'held', callee: 'held', real: true },
    ],
    marks: { ...none, 'amplifiers:quadratic': ['label', 'name'], 'amplifiers:growing': ['name'], repeats: ['held'] },
  },
  {
    id: 'page-changes',
    scenario: 'page-changes',
    slope: 'superlinear',
    problem: 'None: the test chooses both how often it calls and how long a page it hands.',
    mechanism: 'Each call scans its input once; the square is the test\'s own loop.',
    before: '165d3102a',
    measured: 'Visits 220/840/3,280/12,960 at n 10–80, all in the test\'s n calls of n lines.',
    source: 'the verification of PR 2725, row 12',
    labels: [{ id: 'scan', callee: 'pageChanges', real: false, class: 'runner as caller' }],
    marks: none,
  },
  {
    ...dispatchFixture,
    id: 'dispatch-global',
    scenario: 'dispatch-global',
    slope: 'superlinear',
    problem: 'Updating one row per dispatch until all rows are updated does quadratic work, even with one render per dispatch.',
    mechanism: 'Each of n dispatches checks n mounted selectors; only the selector whose value changed renders.',
    measured: 'At 16, 32, 64 and 128 rows, each dispatch checks n selectors and renders one row.',
    fix: 'Notify the changed row by index.',
    labels: [
      { id: 'scan', caller: 'updateRows', callee: 'dispatchGlobal', real: true },
      { id: 'updates', callee: 'updateRows', real: true },
    ],
    marks: { ...none, 'amplifiers:quadratic': ['scan'], repeats: ['updates'] },
  },
  {
    id: 'react-placement',
    scenario: 'react-placement',
    slope: 'superlinear',
    problem: 'Under `enablePermanentTree`, creating 10,000 rows took 264 ms and swapping 2 of 1,000 rows took 33 ms.',
    mechanism:
      'Each placed row scans every later placed sibling for a host node to insert before: n placements × n siblings. A known miss: the commit recursion is charged to the runner, whose rows are never quadratic, though `createRows` and `flushMutationEffects` run instrumented around it. With every sibling new, the scan is the same as React without the flag.',
    before: 'An excerpt of React at aidenybai/react 86412bb behind `enablePermanentTree`: the commit recursion and the scan for an insertion anchor, cut to placing new rows into one host parent.',
    measured:
      'The pull request: create 10k rows 264 → 42 ms, swap 2 of 1,000 rows 33 → 2.6 ms. Timed here under jsdom, React built with the flag on, median of 5: create 4k → 8k → 16k rows 113.5 → 296.2 → 814.0 ms before (slope 1.5), 74.2 → 163.8 → 318.2 ms after; swap 2 of 4k → 8k → 16k rows 347.7 → 1,341.6 → 5,719.0 ms before (slope 2.1), 19.0 → 38.2 → 83.6 ms after.',
    fix: 'Find each insertion anchor once per parent and cache it, and insert a run of placed rows as one batch.',
    source: 'aidenybai/react#1',
    labels: [
      { id: 'commit', callee: 'recursivelyTraverseMutationEffects', real: true },
      { id: 'rows', callee: 'createRows', real: true },
    ],
    marks: { ...none, repeats: ['rows'] },
  },
  {
    ...linearDispatchFixture,
    id: 'dispatch-indexed',
    scenario: 'dispatch-indexed',
    mechanism: 'Each of n dispatches checks one selector and renders one row.',
  },
  {
    ...linearDispatchFixture,
    id: 'dispatches-only',
    scenario: 'dispatches-only',
    mechanism: 'Each of n dispatches checks 128 selectors and renders one row.',
  },
  {
    ...linearDispatchFixture,
    id: 'mounted-rows-only',
    scenario: 'mounted-rows-only',
    mechanism: 'Each of 16 dispatches checks n selectors and renders one row.',
  },
  ...(
    [
      ['set-columns', 'A function called once per column, the later columns longer.', 'bigger inputs per call, not accumulation'],
      ['case-lines', 'An O(1) add whose next call flushes the previous segment.', 'deferred flush'],
      ['arm-name', 'A constant-cost lookup called once per arm.', 'constant-cost callee'],
      ['bounded', 'A loop capped by a budget of 8, whatever is asked.', 'bounded'],
      ['run-cache', 'An amortised O(1) read through a cache of the last run.', 'amortised'],
      ['region-states', 'A sort and one sweep: n log n.', 'n log n'],
    ] as const
  ).map(
    ([id, mechanism, kind]): Case => ({
      id,
      scenario: id,
      slope: id === 'bounded' ? 'flat' : 'linear',
      problem: `None: the verification of PR 2725 marked it; the false class is "${kind}".`,
      mechanism,
      before: '165d3102a',
      measured: 'Visits grow in step with n.',
      source: 'the verification of PR 2725',
      labels: [],
      marks: none,
    }),
  ),
];
