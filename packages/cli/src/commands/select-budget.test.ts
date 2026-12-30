import { describe, expect, it } from 'vitest';
import { kept, type SuiteTimes } from '@variance-authority/sense/suites';
import type {
  ExecutionNarrowing,
  SelectionCause,
  SelectionReason,
  TestDistance,
} from '@variance-authority/sense/narrowing';
import { withinBudget } from './select-budget.js';
import type { Leg } from './select-leg.js';
import { suiteOf } from './select-suite.fixture.js';
import { withEdits, type SelectInput } from './select-reading.fixture.js';

/**
 * `VARIANCE_AUTHORITY_BUDGET`: the edit loop's ceiling of recorded test time.
 *
 * The cut orders what the leg selected — the changed files' own tests, then
 * importers in their package, then importers in other packages, nearest first
 * and shortest first — and takes files until the next would pass the ceiling.
 * The runner receives the files admitted to the budget as an explicit set.
 */

const CHANGED = 'packages/a/src/widget.ts';
const EDITED = 'packages/a/src/edited.test.ts';
const OWN = 'packages/a/src/widget.test.ts';
const OTHER = 'packages/a/src/other.test.ts';
const UNTIMED = 'packages/a/src/untimed.test.ts';
const FAR = 'packages/a/src/far.test.ts';
const USES = 'packages/b/src/uses.test.ts';
const GHOST = 'packages/b/src/ghost.test.ts';
const IDLE = 'packages/b/src/idle.test.ts';
const WHOLE = [EDITED, FAR, GHOST, IDLE, OTHER, OWN, UNTIMED, USES];
const collected = new Set(WHOLE);
const DISTANCES: readonly TestDistance[] = [
  { test: EDITED, bearing: 'precondition', hops: 0, from: EDITED },
  { test: OWN, bearing: 'direct', hops: 1, from: CHANGED, enters: [CHANGED] },
  { test: OTHER, bearing: 'direct', hops: 1, from: CHANGED, enters: [CHANGED] },
  { test: UNTIMED, bearing: 'direct', hops: 1, from: CHANGED, enters: [CHANGED] },
  { test: USES, bearing: 'direct', hops: 1, from: CHANGED, enters: [CHANGED] },
  { test: FAR, bearing: 'transitive', hops: 2, from: CHANGED },
  { test: GHOST, bearing: 'unexplained' },
];
const TIMES: SuiteTimes = {
  recording: '/cache/coverage.bin',
  times: new Map([[EDITED, 3000], [OWN, 4000], [OTHER, 9000], [FAR, 1000], [USES, 500], [GHOST, 200], [IDLE, 100]]),
};
const home = (file: string) => file.split('/').slice(0, 2).join('/');

function input(): SelectInput {
  const narrowing: ExecutionNarrowing = {
    whole: WHOLE,
    entered: WHOLE.filter((test) => test !== IDLE),
    unread: [],
    stale: [],
    because: [],
  };
  return { at: '/cache/coverage.bin', commit: 'c0ffee', ground: { kind: 'read', narrowing, distances: DISTANCES } };
}

const leg = (from: number, to: number): Leg => ({ from, to, by: 'environment' });
const runs = (selection: Parameters<typeof kept>[0]) => kept(selection, WHOLE);

describe('the edit loop under a budget', () => {
  it('prices journal edits alone unless no whole observation can narrow the change', () => {
    const journal = [EDITED];
    const moved = [EDITED, OTHER];
    const read = input();
    if (read.ground.kind !== 'read') throw new Error('expected a readable journal');
    const empty = { ...read.ground, narrowing: { ...read.ground.narrowing, whole: [], entered: [] } };
    expect(withEdits(read, moved, journal).edited).toEqual(journal);
    expect(withEdits({ ...read, ground: empty }, moved, journal).edited).toEqual(moved);
    expect(withEdits({ ...read, ground: { kind: 'no-journal' } }, moved, journal).edited).toEqual(moved);
  });

  it('runs only the changed files\' own tests when no distance was asked, as many as fit', () => {
    const cut = withinBudget(suiteOf(input(), leg(0, 1)), TIMES, { seconds: 15, asked: false }, home);

    // 3 s and 4 s fit; the next own test, 9 s, would pass 15 s. The importer in another package is not own.
    expect(runs(cut)).toEqual([EDITED, OWN]);
    expect([...cut.left ?? []].sort()).toEqual([FAR, OTHER, UNTIMED, GHOST, USES]);
  });

  it('takes the changed files\' own tests shortest first, whatever their hops', () => {
    const times: SuiteTimes = { recording: '/cache/coverage.bin', times: new Map([...TIMES.times, [EDITED, 5000]]) };
    const cut = withinBudget(suiteOf(input(), leg(0, 1)), times, { seconds: 4, asked: false }, home);

    // The edited test is 0 hops and 5 s; the 4 s test one hop away is taken before it, and fits.
    expect(runs(cut)).toEqual([OWN]);
  });

  it('says what it ran and what it left', () => {
    const cut = withinBudget(suiteOf(input(), leg(0, 1)), TIMES, { seconds: 15, asked: false }, home);

    expect(cut.notes).toContain('`VARIANCE_AUTHORITY_BUDGET=15` ran 2 of 5 selected, 7.0 s of 25.5 s recorded; 3 are left for CI:');
    expect(cut.notes).toContain(`  ${OTHER}, 9.0 s`);
    expect(cut.notes).toContain(`  ${UNTIMED}, 9.0 s`);
    expect(cut.notes).toContain(`  ${USES}, 500 ms`);
  });

  it('takes own tests, then importers in their package, then importers in other packages, when a distance was asked', () => {
    const cut = withinBudget(suiteOf(input(), leg(0, 2)), TIMES, { seconds: 26, asked: true }, home);

    // 25 s of own tests, then the 1 s importer two hops away in the same package before the 0.5 s one hop away in another.
    expect(runs(cut)).toEqual([EDITED, FAR, OTHER, OWN, UNTIMED]);
    expect([...cut.left ?? []].sort()).toEqual([GHOST, USES]);
  });

  it('counts a file with no recorded duration at the slowest recorded duration of its package', () => {
    const cut = withinBudget(suiteOf(input(), leg(0, 1)), TIMES, { seconds: 25, asked: true }, home);

    // Priced at package a's 9 s, the untimed test fills the 25 s, and the 0.5 s importer no longer fits.
    expect(runs(cut)).toContain(UNTIMED);
    expect(runs(cut)).not.toContain(USES);
  });

  it.each([[false, 15], [true, 26], [true, 1000], [false, 0]])('selects no file the leg did not, asked %s within %s s', (asked, seconds) => {
    const whole = suiteOf(input(), leg(0, 2));
    const cut = withinBudget(whole, TIMES, { seconds, asked }, home);

    expect(runs(cut).every((file) => runs(whole).includes(file))).toBe(true);
    expect([...whole.skip].every((file) => cut.skip.has(file))).toBe(true);
  });

  describe('the files the change edited', () => {
    const NEW = 'packages/a/src/new.test.ts';

    it('admits a new test the record never saw, with no collection and no budget left', () => {
      const selection = { ...suiteOf(input(), leg(0, 1)), changed: [NEW, CHANGED] };
      const cut = withinBudget(selection, TIMES, { seconds: 0, asked: false }, home);

      // The runner keeps what it collects of the edits: the new test, not the changed source file.
      expect(kept(cut, [...WHOLE, NEW])).toEqual([NEW]);
      expect(cut.left?.has(NEW)).not.toBe(true);
    });

    it('admits an edited test priced above the budget, and spends its time first', () => {
      const selection = { ...suiteOf(input(), leg(0, 1)), changed: [OTHER] };

      // 9 s of the edit is spent first: 1 s is left, and no own test fits it.
      expect(runs(withinBudget(selection, TIMES, { seconds: 10, asked: false }, home))).toEqual([OTHER]);
      // 4 s is left: the 3 s own test fits, the 4 s one after it does not.
      expect(runs(withinBudget(selection, TIMES, { seconds: 13, asked: false }, home))).toEqual([EDITED, OTHER]);
      expect(runs(withinBudget(selection, TIMES, { seconds: 1, asked: true }, home))).toEqual([OTHER]);
    });

    it('admits every edited test whether or not the runner collected first', () => {
      const selection = { ...suiteOf(input(), leg(0, 1)), changed: [EDITED, OWN, 'packages/a/src/helper.ts'] };
      const files = [OWN];

      const late = withinBudget(selection, TIMES, { seconds: 0, asked: true }, home);
      expect(kept(late, files)).toEqual(files);
      const early = withinBudget(selection, TIMES, { seconds: 0, asked: true, collected: new Set(files) }, home);
      expect(kept(early, files)).toEqual(files);
    });

    it('says how many edited files ran outside the budget', () => {
      const selection = { ...suiteOf(input(), leg(0, 1)), changed: [OTHER, NEW] };
      const cut = withinBudget(selection, TIMES, { seconds: 10, asked: false }, home);

      expect(cut.notes[0]).toBe('`VARIANCE_AUTHORITY_BUDGET=10` ran 0 of 4 selected, 0 ms of 16.5 s recorded; 4 are left for CI:');
      expect(cut.notes).toContain('1 edited test file runs outside the budget, 9.0 s recorded and spent first');
      expect(cut.notes).toContain('the runner checks 1 untimed edited path for tests, outside the budget');
    });

    it('admits none of the edited files in a wave past 0 hops, which are the first wave\'s', () => {
      const selection = { ...suiteOf(input(), leg(1, 2)), changed: [OTHER, NEW] };
      const cut = withinBudget(selection, TIMES, { seconds: 0, asked: true, from: 1 }, home);

      expect(kept(cut, [...WHOLE, NEW])).toEqual([]);
    });
  });

  it.each([2, 1000])('runs only budget-admitted files when the runner discovers an extra file (budget %s s)', (seconds) => {
    const base = suiteOf(input(), leg(0, 2));
    const whole = { ...base, notes: ['runner note'], reading: { ...base.reading, notes: ['reading note'] } };
    const discoveredOnly = 'packages/c/src/discovered.test.ts';
    const discovered = [...WHOLE, discoveredOnly];
    expect(kept(whole, discovered)).toContain(discoveredOnly);

    const cut = withinBudget(whole, TIMES, { seconds, asked: true }, home);
    const empty = withinBudget(whole, TIMES, { seconds, asked: true, collected: new Set() }, home);
    expect(empty.only).toEqual(new Set());

    expect(kept(cut, discovered)).toEqual(seconds === 2 ? [] : runs(whole));
    expect(cut.notes.at(-1)).toBe('runner note');
    expect(cut.reading.notes.at(-1)).toBe('reading note');
  });

  it('cuts nothing from a selection that declined to narrow, and says why', () => {
    const declined: SelectInput = { at: '/cache/coverage.bin', ground: { kind: 'no-journal' } };
    const whole = suiteOf(declined, leg(0, 1));
    const cut = withinBudget(whole, TIMES, { seconds: 15, asked: false }, home);

    expect(cut.skip).toEqual(whole.skip);
    expect(cut.notes[0]).toMatch(/^`VARIANCE_AUTHORITY_BUDGET=15` cuts nothing: /u);
  });

  describe('a suite a local change runs whole, because it moved a `before` entry', () => {
    const SETUP = 'packages/a/vitest.setup.ts';
    const before: SelectInput = { at: '/cache/coverage.bin', ground: { kind: 'before', whole: `the suite rests on ${SETUP}`, rests: [SETUP] } };
    const local = (changed: readonly string[]) => ({ ...suiteOf(before, leg(0, 2)), changed });

    it('runs the test files the change edited, and leaves every other test file of the suite to CI', () => {
      const cut = withinBudget(local([SETUP, OWN, EDITED]), TIMES, { seconds: 20, asked: true, collected }, home);

      expect(runs(cut)).toEqual([EDITED, OWN]);
      expect(cut.declined).toBeUndefined();
      expect(cut.notes[0]).toBe(
        `\`VARIANCE_AUTHORITY_BUDGET=20\` ran the 2 timed test files the change edited, 7.0 s recorded; ` +
          `every other test file of the suite is left for CI, which runs it whole: the suite rests on ${SETUP}`,
      );
    });

    it('runs every edited test file, though their time passes the budget', () => {
      const cut = withinBudget(local([SETUP, OWN, EDITED]), TIMES, { seconds: 5, asked: false, collected }, home);

      expect(runs(cut)).toEqual([EDITED, OWN]);
    });

    it('hands on an edited test file the runner collects and the record does not time', () => {
      const cut = withinBudget(local([SETUP, OWN, UNTIMED, 'packages/b/src/elsewhere.test.ts']), TIMES, { seconds: 20, asked: true, collected }, home);

      expect(runs(cut)).toEqual([OWN, UNTIMED]);
      expect(cut.notes[0]).toMatch(/ ran the 1 timed test file the change edited, 4\.0 s recorded, and 1 it does not time; /u);
      expect(cut.notes).toContain(`  ${UNTIMED}`);
    });

    it('does not count a setup edit as a test run before collection', () => {
      const cut = withinBudget(local([SETUP]), TIMES, { seconds: 3, asked: true }, home);
      expect(runs(cut)).toEqual([]);
      expect(cut.notes[0]).toContain('the runner checks 1 untimed path for tests');
    });

    it('leaves untimed edits to the runner when collection comes later', () => {
      const cut = withinBudget(local([SETUP, OWN, EDITED, UNTIMED]), TIMES, { seconds: 3, asked: true }, home);
      expect(runs(cut)).toEqual([EDITED, OWN, UNTIMED]);
    });

    it('drops a shard placement, whose waves would run the suite whole again', () => {
      const placed = { ...local([SETUP, OWN]), placing: { skip: new Set<string>(), only: new Set(WHOLE) } };
      const cut = withinBudget(placed, TIMES, { seconds: 20, asked: true, collected }, home);

      expect(cut.placing).toBeUndefined();
      expect(runs(cut)).toEqual([OWN]);
    });

    it('runs none of the edited test files in a wave past 0 hops, which are the first wave\'s', () => {
      const cut = withinBudget(local([SETUP, OWN, EDITED]), TIMES, { seconds: 20, asked: true, from: 3, collected }, home);

      expect(runs(cut)).toEqual([]);
      expect(cut.notes[0]).toMatch(/ runs none of the 2 files the change edited, which are the wave from 0 hops'; /u);
    });

    it('cuts nothing when the record\'s times could not be read, or hold none', () => {
      for (const times of [{ unread: 'nothing is recorded there' }, { recording: '/cache/coverage.bin', times: new Map<string, number>() }] satisfies SuiteTimes[]) {
        const cut = withinBudget(local([SETUP, OWN]), times, { seconds: 20, asked: true, collected }, home);

        expect(runs(cut)).toEqual(WHOLE);
        expect(cut.notes[0]).toMatch(/^`VARIANCE_AUTHORITY_BUDGET=20` cuts nothing: /u);
      }
    });

    it('runs no test when the change edited none', () => {
      const cut = withinBudget(local([SETUP]), TIMES, { seconds: 20, asked: true, collected }, home);

      expect(runs(cut)).toEqual([]);
    });

    it('cuts nothing from the same reading when it carries no change', () => {
      const whole = suiteOf(before, leg(0, 2));
      const cut = withinBudget(whole, TIMES, { seconds: 20, asked: true, collected }, home);

      expect(runs(cut)).toEqual(WHOLE);
      expect(cut.notes[0]).toMatch(/^`VARIANCE_AUTHORITY_BUDGET=20` cuts nothing: /u);
    });
  });

  describe('the changed regions the own tests left, when no distance was asked', () => {
    const LONELY = 'packages/a/src/lonely.ts';
    const NEAR = 'packages/a/src/near.test.ts';
    const DEEP = 'packages/b/src/deep.test.ts';
    const LONE = 'packages/c/src/lone.test.ts';
    const tests = [OWN, USES, NEAR, DEEP, LONE];
    const region = (file: string, name: string, startLine: number): SelectionReason => ({ kind: 'region', file, name, path: '', startLine, endLine: startLine + 5 });
    const distances: readonly TestDistance[] = [
      { test: OWN, bearing: 'direct', hops: 1, from: CHANGED, enters: [CHANGED] },
      { test: USES, bearing: 'direct', hops: 1, from: CHANGED, enters: [CHANGED] },
      { test: NEAR, bearing: 'transitive', hops: 2, from: CHANGED },
      { test: DEEP, bearing: 'transitive', hops: 3, from: CHANGED },
      { test: LONE, bearing: 'transitive', hops: 4, from: LONELY },
    ];
    const second = new Map(tests.map((test) => [test, 1000]));
    const timed: SuiteTimes = { recording: '/cache/coverage.bin', times: second };
    const reading = (causes: readonly SelectionCause[]): SelectInput => ({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      ground: { kind: 'read', narrowing: { whole: tests, entered: tests, unread: [], stale: [], because: causes }, distances },
    });
    // The own test enters `f`; `g` and `h` only wider tests enter, and `lonely.ts` has no own test at all.
    const GAPS: readonly SelectionCause[] = [
      { test: OWN, via: [region(CHANGED, 'f', 1)] },
      { test: USES, via: [region(CHANGED, 'f', 1)] },
      { test: NEAR, via: [region(CHANGED, 'g', 10)] },
      { test: DEEP, via: [region(CHANGED, 'g', 10), region(CHANGED, 'h', 20)] },
      { test: LONE, via: [region(LONELY, 'k', 1)] },
    ];
    const ran = (selection: Parameters<typeof kept>[0]) => [...kept(selection, tests)].sort();

    it('runs the tests that enter what the own tests did not, the one adding most first, however many hops away', () => {
      const cut = withinBudget(suiteOf(reading(GAPS), leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 15, asked: false }, home);

      // DEEP adds `g` and `h`, after which NEAR adds nothing; LONE is the only test of a file with none of its own.
      expect(ran(cut)).toEqual([DEEP, LONE, OWN].sort());
      expect(cut.notes).toContain('own tests entered 1 of 4 changed regions the selected tests entered; 2 other test files enter 3 more');
    });

    it('runs only the own tests when they enter every changed region, though wider tests enter them too', () => {
      const covered: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1), region(CHANGED, 'g', 10)] },
        { test: USES, via: [region(CHANGED, 'f', 1)] },
        { test: DEEP, via: [region(CHANGED, 'g', 10)] },
      ];
      const cut = withinBudget(suiteOf(reading(covered), leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([OWN]);
      expect(cut.notes).toContain('own tests entered 2 of 2 changed regions the selected tests entered');
    });

    it('counts what an edited own test enters, so a source edited with its test runs that test alone', () => {
      const covered: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1), region(CHANGED, 'g', 10)] },
        { test: USES, via: [region(CHANGED, 'f', 1)] },
        { test: DEEP, via: [region(CHANGED, 'g', 10)] },
      ];
      const selection = { ...suiteOf(reading(covered), leg(0, Number.MAX_SAFE_INTEGER)), changed: [OWN, CHANGED] };
      const cut = withinBudget(selection, timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([OWN]);
      expect(cut.notes).toContain('own tests entered 2 of 2 changed regions the selected tests entered');
    });

    it('counts the regions an edited own test recorded, so an importer of the same file adds nothing', () => {
      const imported: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1)] },
        { test: DEEP, via: [{ kind: 'importer', trail: [CHANGED, DEEP] }] },
      ];
      const selection = { ...suiteOf(reading(imported), leg(0, Number.MAX_SAFE_INTEGER)), changed: [OWN, CHANGED] };
      const cut = withinBudget(selection, timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([OWN]);
    });

    it('runs the nearest test of a changed file the import graph alone reaches, with no region recorded', () => {
      const imported: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1)] },
        { test: LONE, via: [{ kind: 'importer', trail: [LONELY, LONE] }] },
      ];
      const cut = withinBudget(suiteOf(reading(imported), leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([LONE, OWN].sort());
      expect(cut.notes).toContain('own tests entered 1 of 2 changed regions the selected tests entered; 1 other test file enters 1 more');
    });

    it('takes the own tests first and the widest addition next, until the budget ends, and says what it left unentered', () => {
      const cut = withinBudget(suiteOf(reading(GAPS), leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 2, asked: false }, home);

      expect(ran(cut)).toEqual([DEEP, OWN].sort());
      expect(cut.notes).toContain('own tests entered 1 of 4 changed regions the selected tests entered; 1 other test file enters 2 more, and the budget leaves 1 unentered');
    });

    it('runs a test for the changed file its import names, though it sits nearer another changed file', () => {
      // LONE is kept by its import of `lonely.ts`; the walk measured it nearest `widget.ts`, whose region the own test entered.
      const imported: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1)] },
        { test: LONE, via: [{ kind: 'importer', trail: [LONELY, LONE] }] },
      ];
      const nearer = distances.map((distance) => (distance.test === LONE ? { ...distance, from: CHANGED } : distance));
      const cut = withinBudget(suiteOf({ ...reading(imported), ground: { ...reading(imported).ground, distances: nearer } } as SelectInput, leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([LONE, OWN].sort());
    });

    it('passes over a wider test the budget cannot hold for the next that fits', () => {
      const priced: SuiteTimes = { recording: '/cache/coverage.bin', times: new Map([...second, [DEEP, 60_000]]) };
      const cut = withinBudget(suiteOf(reading(GAPS), leg(0, Number.MAX_SAFE_INTEGER)), priced, { seconds: 15, asked: false }, home);

      // DEEP would add `g` and `h` but costs a minute; NEAR adds `g`, LONE adds `lonely.ts`'s `k`, and `h` is left.
      expect(ran(cut)).toEqual([LONE, NEAR, OWN].sort());
      expect(cut.notes).toContain('own tests entered 1 of 4 changed regions the selected tests entered; 2 other test files enter 2 more, and the budget leaves 1 unentered');
    });

    it('counts only the regions the own tests it ran entered', () => {
      const SECOND = 'packages/a/src/second.test.ts';
      const owned: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1)] },
        { test: SECOND, via: [region(CHANGED, 'g', 10)] },
      ];
      const both = [...distances, { test: SECOND, bearing: 'direct', hops: 1, from: CHANGED, enters: [CHANGED] } satisfies TestDistance];
      const priced: SuiteTimes = { recording: '/cache/coverage.bin', times: new Map([...second, [SECOND, 5000]]) };
      const input: SelectInput = {
        at: '/cache/coverage.bin',
        commit: 'c0ffee',
        ground: { kind: 'read', narrowing: { whole: [...tests, SECOND], entered: [...tests, SECOND], unread: [], stale: [], because: owned }, distances: both },
      };
      const cut = withinBudget(suiteOf(input, leg(0, Number.MAX_SAFE_INTEGER)), priced, { seconds: 2, asked: false }, home);

      expect(ran(cut)).toEqual([OWN]);
      expect(cut.notes).toContain('own tests entered 1 of 2 changed regions the selected tests entered; and the budget leaves 1 unentered');
    });

    it('says it ran the own tests alone when the selection names no changed regions', () => {
      const unnamed: SelectInput = { at: '/cache/coverage.bin', commit: 'c0ffee', ground: { kind: 'read', narrowing: { whole: tests, entered: tests, unread: [], stale: [] }, distances } };
      const cut = withinBudget(suiteOf(unnamed, leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([OWN]);
      expect(cut.notes).toContain("the selection names no test's changed regions, so the budget ran the own tests alone");
    });

    it('counts a read by the region it recorded, or else by the file it read, and a changed setup as adding nothing', () => {
      const read = (file: string, at?: SelectionReason): SelectionReason => ({ kind: 'reader', name: 'value', file, reader: file, ...(at?.kind === 'region' ? { region: at } : {}) });
      const reads: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1)] },
        { test: USES, via: [region(CHANGED, 'f', 1)] },
        { test: NEAR, via: [read(CHANGED, region(CHANGED, 'g', 10))] },
        { test: DEEP, via: [{ kind: 'precondition', name: 'vitest.setup.ts' }] },
        { test: LONE, via: [read(LONELY)] },
      ];
      const cut = withinBudget(suiteOf(reading(reads), leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([LONE, NEAR, OWN].sort());
      expect(cut.notes).toContain('own tests entered 1 of 3 changed regions the selected tests entered; 2 other test files enter 2 more');
    });

    it('runs a test within two imports the record never saw whole, though the region it names the own tests entered', () => {
      // NEAR entered `f`, which OWN entered too; the record never saw NEAR whole, so what else it enters is unknown.
      const partial: readonly SelectionCause[] = [
        { test: OWN, via: [region(CHANGED, 'f', 1)] },
        { test: NEAR, via: [region(CHANGED, 'f', 1)] },
      ];
      const input: SelectInput = {
        at: '/cache/coverage.bin',
        commit: 'c0ffee',
        ground: { kind: 'read', narrowing: { whole: tests, entered: [OWN, NEAR], incomplete: [NEAR], unread: [], stale: [], because: partial }, distances: distances.filter((distance) => distance.test === OWN || distance.test === NEAR) },
      };
      const cut = withinBudget(suiteOf(input, leg(0, Number.MAX_SAFE_INTEGER)), timed, { seconds: 15, asked: false }, home);

      expect(ran(cut)).toEqual([NEAR, OWN].sort());
      expect(cut.notes).toContain('1 test file within two imports the record never saw whole runs as well');
    });

    it('orders by hops as before when a distance was asked', () => {
      const cut = withinBudget(suiteOf(reading(GAPS), leg(0, 2)), timed, { seconds: 2, asked: true }, home);

      expect(ran(cut)).toEqual([NEAR, OWN].sort());
    });
  });

  it('cuts nothing from a selection imports chose, which holds no hops, and says why', () => {
    const whole = suiteOf(input(), undefined);
    const fell = { ...whole, reading: { ...whole.reading, fell: { rung: 'importers' as const, from: 'no journal', left: [] } } };
    const cut = withinBudget(fell, TIMES, { seconds: 1, asked: false }, home);

    expect(cut.skip).toEqual(whole.skip);
    expect(cut.notes[0]).toMatch(/^`VARIANCE_AUTHORITY_BUDGET=1` cuts nothing: imports chose the selection/u);
  });

  it('cuts nothing when the record holds no times, and says why', () => {
    const whole = suiteOf(input(), leg(0, 1));
    const cut = withinBudget(whole, { unread: 'nothing is recorded there' }, { seconds: 15, asked: false }, home);

    expect(cut.skip).toEqual(whole.skip);
    expect(cut.notes[0]).toBe('`VARIANCE_AUTHORITY_BUDGET=15` cuts nothing: nothing is recorded there');
  });

  it('cuts nothing when the record holds a run with no file timed, and says why', () => {
    const whole = suiteOf(input(), leg(0, 1));
    const cut = withinBudget(whole, { recording: '/cache/coverage.bin', times: new Map() }, { seconds: 15, asked: false }, home);

    expect(cut.skip).toEqual(whole.skip);
    expect(cut.notes[0]).toMatch(/^`VARIANCE_AUTHORITY_BUDGET=15` cuts nothing: /u);
  });

  it('cuts nothing when the hops were measured on a graph that is not the checkout\'s, and says why', () => {
    const read = input();
    const stale: SelectInput = { ...read, ground: { ...read.ground, stale: 'the source index could not be brought up to it' } as SelectInput['ground'] };
    const whole = suiteOf(stale, leg(0, Number.MAX_SAFE_INTEGER));
    const cut = withinBudget(whole, TIMES, { seconds: 15, asked: false }, home);

    expect(runs(cut)).toEqual(runs(whole));
    expect(cut.notes[0]).toMatch(/^`VARIANCE_AUTHORITY_BUDGET=15` cuts nothing: /u);
  });
});
