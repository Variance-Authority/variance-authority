import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import {
  decodeExecutionIndex,
  encodeAsSetExecutionIndex,
  type ExecutionBlock,
  type ExecutionIndex,
} from '@variance-authority/sense/execution';
import { landCases } from '@variance-authority/sense/landing';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { motionAgainst, motionOfLast, motionOfRuns, runsWrote } from './covering-motion.js';
import { motionText } from './covering-motion-text.js';
import { DISCOUNTS, REFUNDS, RUNS, block, checkout, enteredIn, git, keep, land, records, runOf, said, text } from './covering-landing-motion.fixture.js';

const CHECKS_OUT = { id: 'flow.test.tsx > checks out', file: 'flow.test.tsx', name: 'checks out', stopped: false };

const cwd = process.cwd();
afterEach(() => process.chdir(cwd));

/** The cases `discounts` ran at the base: both functions. */
const RETIRED: ExecutionIndex = {
  tests: [DISCOUNTS],
  modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 10, [0]), block('round', 30, [0])] }],
};

describe('the before layer of a landing', () => {
  /** `count` lines of a module, each a comment naming its line. */
  const lines = (count: number, word = 'line') => Array.from({ length: count }, (_, at) => `// ${word} ${at + 1}\n`).join('');
  const BASE_TEXT = lines(60);
  // Twenty lines written above the rest, so every region now stands where the one below it stood.
  const HEAD_TEXT = `${lines(20, 'added')}${BASE_TEXT}`;

  /** A checkout whose `src/total.ts` is `BASE_TEXT` at `base`, and `HEAD_TEXT` at `head`, which is checked out. */
  async function changed(): Promise<{ root: string; base: string; head: string }> {
    const { root } = await checkout();
    await writeFile(join(root, 'src/total.ts'), BASE_TEXT);
    git(root, ['commit', '--quiet', '-am', 'base']);
    const base = git(root, ['rev-parse', 'HEAD']);
    await writeFile(join(root, 'src/total.ts'), HEAD_TEXT);
    git(root, ['commit', '--quiet', '-am', 'change']);
    return { root, base, head: git(root, ['rev-parse', 'HEAD']) };
  }

  it('reads nothing moved for test files a change left alone, when the shards of one run landed at its commit', async () => {
    // The run ran two untouched test files over the shifted module, and each
    // case still calls what it called at the base.
    const { root, base, head } = await changed();
    const dir = await records();
    const previous = {
      index: encodeAsSetExecutionIndex({
        tests: [DISCOUNTS, CHECKS_OUT],
        modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 10, [0]), block('round', 30, [1])] }],
      }),
      last: Buffer.from(JSON.stringify({ commit: base, at: '2026-09-25T00:00:00.000Z', files: [DISCOUNTS.file, CHECKS_OUT.file], cases: [] })),
    };
    // The one record the combine folds the run's shards into.
    const path = join(dir, 'combined.bin');
    await keep(path, {
      tests: [DISCOUNTS, CHECKS_OUT],
      modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 30, [0]), block('round', 50, [1])] }],
    });
    const modules = [{ file: 'src/total.ts', sourceDigest: digestString(HEAD_TEXT) }];
    const tests = [DISCOUNTS, CHECKS_OUT].map((test) => ({ file: test.file, complete: true }));
    const execution = join(dir, 'coverage.bin');
    const { sections } = await landCases(execution, previous, root, { path, coverage: { commit: head, tests, modules } }, new Map([['src/total.ts', digestString(BASE_TEXT)]]), base);
    await writeTestCoverage(execution, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: [] }, sections);

    const full = decodeExecutionIndex(sections.index!);
    const wrote = await runsWrote(execution, { commit: head, landings: [{ files: [DISCOUNTS.file, CHECKS_OUT.file] }] });
    const motion = await motionOfRuns(full, execution, wrote, root);

    expect(motion.base.at).toBe(base);
    expect(motion.moved?.regions).toEqual([]);
    expect(motion.moved?.testFiles).toEqual([]);
    expect(motion.unmeasured).toBeUndefined();
  });

  it('leaves a module the layer was cut from another text unmeasured, rather than read its regions as lost', async () => {
    const { root, base, head } = await changed();
    const execution = join(await records(), 'coverage.bin');
    const last = { commit: head, before: base, at: '2026-09-25T00:00:00.000Z', files: [DISCOUNTS.file], cases: [DISCOUNTS.id] };
    // At the base `discounts` called both regions; now no case calls either, twenty lines down.
    const full: ExecutionIndex = {
      tests: [DISCOUNTS],
      modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 30, []), block('round', 50, [])] }],
    };
    const read = async () => motionOfRuns(full, execution, await runsWrote(execution, { commit: head, landings: [{ files: [DISCOUNTS.file] }] }), root);
    await keep(execution, full, { before: RETIRED, last: { ...last, beforeTexts: { 'src/total.ts': digestString(HEAD_TEXT) } } });

    const motion = await read();

    expect(motion.moved?.regions).toEqual([]);
    expect(motion.unmeasured).toEqual(['src/total.ts']);
    expect(motionText(motion)).toContain(
      `Not compared, the cases before were recorded over another text than ${base.slice(0, 12)} holds: src/total.ts.`,
    );

    // The same layer named at the base's text is compared, and loses both.
    await keep(execution, full, { before: RETIRED, last: { ...last, beforeTexts: { 'src/total.ts': digestString(BASE_TEXT) } } });
    const compared = await read();
    expect(compared.moved?.regions.map((region) => [region.name, region.motion])).toEqual([['applyDiscount', 'lost'], ['round', 'lost']]);
    expect(compared.unmeasured).toBeUndefined();

    // A layer that names texts, but none for this module, was cut from a text nobody knew.
    await keep(execution, full, { before: RETIRED, last: { ...last, beforeTexts: { 'src/other.ts': digestString(BASE_TEXT) } } });
    const unnamed = await read();
    expect(unnamed.moved?.regions).toEqual([]);
    expect(unnamed.unmeasured).toEqual(['src/total.ts']);
    expect(motionText(unnamed)).toContain(
      `Not compared, the cases before were recorded over another text than ${base.slice(0, 12)} holds: src/total.ts.`,
    );
  });

  describe('of a run that left out a case of its test file', () => {
    it('calls the region of a case lost once its test file is deleted, though the edit touched the region', async () => {
      const { root } = await checkout();
      const gone = { ...REFUNDS, id: 'src/gone.test.ts::refunds', file: 'src/gone.test.ts' };
      await writeFile(join(root, gone.file), 'it("refunds", () => {});\n');
      const commit = async (over: string) => {
        await writeFile(join(root, 'src/total.ts'), over);
        git(root, ['add', '-A']);
        git(root, ['commit', '--quiet', '-m', 'step']);
        return git(root, ['rev-parse', 'HEAD']);
      };
      const [before, after] = [text({}), text({ refund: 1 })];
      const base = await commit(before);
      const both = enteredIn(RUNS.whole.entered);
      const whole = await land(root, {}, { ran: { ...both, tests: [DISCOUNTS, gone] }, finished: true }, base, before);
      await rm(join(root, gone.file));
      const head = await commit(after);
      const part = await land(root, whole.sections, runOf('part'), head, after, { text: before, commit: base });

      expect(said(await motionAgainst(part.execution, whole.execution, { since: base, mergeBase: base }, root)))
        .toEqual({ lost: ['refund lost'], left: ['refund'], unmeasured: [] });
    });

    it('says a region was not measured at the base when the run after it runs that case again and it enters', async () => {
      const { root } = await checkout();
      const commit = async (over: string) => {
        await writeFile(join(root, 'src/total.ts'), over);
        git(root, ['add', '-A']);
        git(root, ['commit', '--quiet', '--allow-empty', '-m', 'step']);
        return git(root, ['rev-parse', 'HEAD']);
      };
      const [before, after] = [text({}), text({ refund: 1 })];
      const base = await commit(before);
      const whole = await land(root, {}, runOf('whole'), base, before);
      const edited = await commit(after);
      const part = await land(root, whole.sections, runOf('part'), edited, after, { text: before, commit: base });
      const head = await commit(after);
      const again = await land(root, part.sections, { ...runOf('whole') }, head, after, { text: after, commit: edited });

      const motion = await motionAgainst(again.execution, part.execution, { since: edited, mergeBase: edited }, root);

      expect(said(motion)).toEqual({ lost: [], left: [], unmeasured: ['refund'] });
      expect(motion.moved?.testFiles).toEqual([]);
      expect(motionText(motion).slice(-2)).toEqual([
        'Not measured at the base, 1 region with a case that had not run since code in that file changed:',
        '  src/total.ts 7-11 function refund — maybe total.test.ts > refunds, now total.test.ts > refunds',
      ]);
    });

    it('calls no region lost when the edit also wrote a region of its name above it', async () => {
      const { root } = await checkout();
      const method = (name: string, by = '1') => `export const ${name} = { render(price: number) {\n  const by = ${by};\n  const kept = price;\n  return kept - by;\n} };\n`;
      const before = [method('cart'), method('refund')].join('\n');
      const after = [method('added'), method('cart'), method('refund', '2')].join('\n');
      const commit = async (over: string) => {
        await writeFile(join(root, 'src/total.ts'), over);
        git(root, ['commit', '--quiet', '-am', 'step']);
        return git(root, ['rev-parse', 'HEAD']);
      };
      // An instrumenter numbers no name: every one of these methods is `render`.
      const top: ExecutionBlock = { ...block('<module>', 1, []), kind: 'module', endLine: 17 };
      const base = await commit(before);
      const whole = await land(root, {}, {
        ran: { tests: [DISCOUNTS, REFUNDS], modules: [{ file: 'src/total.ts', blocks: [{ ...top, endLine: 11 }, block('render', 1, [0]), block('render', 7, [1])] }] },
        finished: true,
      }, base, before);
      const head = await commit(after);
      const part = await land(root, whole.sections, {
        ran: { tests: [DISCOUNTS], modules: [{ file: 'src/total.ts', blocks: [top, block('render', 1, []), block('render', 7, [0]), block('render', 13, [])] }] },
        finished: false,
      }, head, after, { text: before, commit: base });

      const motion = await motionAgainst(part.execution, whole.execution, { since: base, mergeBase: base }, root);

      expect(motion.moved?.regions).toEqual([]);
      expect(motion.moved?.unmeasured?.map((region) => [region.name, region.startLine])).toEqual([['render', 13]]);
    });

    it('calls no region lost when the edits put a comment around it and took it away', async () => {
      const { root } = await checkout();
      const refund = 'export function refund(price: number) {\n  return -price;\n}\n';
      const total = 'export function total(price: number) {\n  return price;\n}\n';
      const [plain, wrapped] = [`${total}${refund}`, `${total}/*\n${refund}*/\n`];
      const top = (endLine: number): ExecutionBlock => ({ ...block('<module>', 1, []), kind: 'module', endLine });
      const commit = async (over: string) => {
        await writeFile(join(root, 'src/total.ts'), over);
        git(root, ['commit', '--quiet', '--allow-empty', '-am', 'step']);
        return git(root, ['rev-parse', 'HEAD']);
      };
      const cut = (blocks: readonly ExecutionBlock[]): ExecutionIndex['modules'] => [{ file: 'src/total.ts', blocks }];
      const base = await commit(plain);
      const whole = await land(root, {}, {
        ran: { tests: [DISCOUNTS, REFUNDS], modules: cut([top(6), { ...block('total', 1, [0]), endLine: 3 }, { ...block('refund', 4, [1]), endLine: 6 }]) },
        finished: true,
      }, base, plain);
      const hidden = await commit(wrapped);
      const part = await land(root, whole.sections, {
        ran: { tests: [DISCOUNTS], modules: cut([top(8), { ...block('total', 1, [0]), endLine: 3 }]) },
        finished: false,
      }, hidden, wrapped, { text: plain, commit: base });
      const head = await commit(plain);
      const last = await land(root, part.sections, {
        ran: { tests: [DISCOUNTS], modules: cut([top(6), { ...block('total', 1, [0]), endLine: 3 }, { ...block('refund', 4, []), endLine: 6 }]) },
        finished: false,
      }, head, plain, { text: wrapped, commit: hidden });

      const motion = await motionAgainst(last.execution, whole.execution, { since: base, mergeBase: base }, root);

      expect(motion.moved?.regions).toEqual([]);
      expect(motion.moved?.testFiles).toEqual([]);
      expect(motion.moved?.unmeasured?.map((region) => region.name)).toEqual(['refund']);
    });

    it.each([
      { edits: 'deleted a branch and wrote it again', steps: [['p'], ['p', 'r']] },
      { edits: 'wrote a branch between two and then reordered them', steps: [['p', 'r', 'q'], ['q', 'r', 'p']] },
    ])('calls no branch lost after two such runs in a row, when the edits $edits', async ({ steps }) => {
      const { root } = await checkout();
      const pick = (names: readonly string[]) => `export function pick(price: string) {\n${names.map((name) => `  if (price === '${name}') {\n    return '${name}';\n  }\n`).join('')}  return '';\n}\n`;
      const cut = (names: readonly string[], entered: Readonly<Record<string, readonly number[]>>, all: readonly number[]): ExecutionIndex['modules'] => [{
        file: 'src/total.ts',
        blocks: [
          { ...block('<module>', 1, []), kind: 'module' as const, endLine: 3 + names.length * 3 },
          { ...block('pick', 1, all), endLine: 3 + names.length * 3 },
          ...names.map((name, at) => ({ ...block('pick', 2 + at * 3, entered[name] ?? []), kind: 'branch' as const, path: `if[${at}]`, endLine: 4 + at * 3 })),
        ],
      }];
      const commit = async (over: string) => {
        await writeFile(join(root, 'src/total.ts'), over);
        git(root, ['commit', '--quiet', '-am', 'step']);
        return git(root, ['rev-parse', 'HEAD']);
      };
      let before = { text: pick(['p', 'q']), commit: await commit(pick(['p', 'q'])) };
      const base = before.commit;
      const whole = await land(root, {}, { ran: { tests: [DISCOUNTS, REFUNDS], modules: cut(['p', 'q'], { p: [0], q: [1] }, [0, 1]) }, finished: true }, base, before.text);
      let last = whole;
      for (const names of steps) {
        const over = pick(names);
        const head = await commit(over);
        last = await land(root, last.sections, { ran: { tests: [DISCOUNTS], modules: cut(names, { p: [0] }, [0]) }, finished: false }, head, over, before);
        before = { text: over, commit: head };
      }

      const motion = await motionAgainst(last.execution, whole.execution, { since: base, mergeBase: base }, root);

      expect(motion.moved?.regions).toEqual([]);
      expect(motion.moved?.testFiles).toEqual([]);
      expect(motion.moved?.unmeasured?.map((region) => region.name)).toContain('pick');
    });

    it.each([
      { left: 'a case of the file that ran', other: REFUNDS, finished: false, line: 'log', says: 'unmeasured', at: 2 },
      { left: 'a whole other file', other: { ...REFUNDS, file: 'test/refunds.test.ts' }, finished: true, line: 'log', says: 'unmeasured', at: 2 },
      // The edit of the last line runs into the guard written under it, so either branch may be the one the case ran.
      { left: 'a case of the file that ran', other: REFUNDS, finished: false, line: 'round', says: 'unplaced', at: 9 },
      { left: 'a whole other file', other: { ...REFUNDS, file: 'test/refunds.test.ts' }, finished: true, line: 'round', says: 'unplaced', at: 9 },
    ] as const)('calls no branch lost but $says when the edit of its $line line renumbered it and the run left out $left', async ({ other, finished, line, says, at }) => {
      const { root } = await checkout();
      const guard = (by: string) => `  if (price > ${by}) {\n    price -= ${by};\n    log(${by});\n    tax(${by});\n    round(${by});\n  }\n`;
      const pick = (...guards: string[]) => `export function pick(price: number) {\n${guards.join('\n')}  return price;\n}\n`;
      const [before, after] = [pick(guard('1'), guard('2')), pick(guard('2').replace(`${line}(2)`, `${line}(20)`), guard('3'))];
      const commit = async (over: string) => {
        await writeFile(join(root, 'src/total.ts'), over);
        git(root, ['commit', '--quiet', '-am', 'step']);
        return git(root, ['rev-parse', 'HEAD']);
      };
      const cut = (whole: readonly number[], first: readonly number[], second: readonly number[]): ExecutionIndex['modules'] => [{
        file: 'src/total.ts',
        blocks: [
          { ...block('<module>', 1, []), kind: 'module' as const, endLine: 16 },
          { ...block('pick', 1, whole), endLine: 16 },
          { ...block('pick', 2, first), kind: 'branch' as const, path: 'if#0/then', endLine: 7 },
          { ...block('pick', 9, second), kind: 'branch' as const, path: 'if#1/then', endLine: 14 },
        ],
      }];
      // A case of a file that is gone runs nowhere, so its test file has to be there.
      await mkdir(join(root, 'test'), { recursive: true });
      await writeFile(join(root, other.file), 'it("refunds", () => {});\n');
      const base = await commit(before);
      const whole = await land(root, {}, { ran: { tests: [DISCOUNTS, other], modules: cut([0, 1], [0], [1]) }, finished: true }, base, before);
      const head = await commit(after);
      const part = await land(root, whole.sections, { ran: { tests: [DISCOUNTS], modules: cut([0], [], []) }, finished }, head, after, { text: before, commit: base });

      const motion = await motionAgainst(part.execution, whole.execution, { since: base, mergeBase: base }, root);

      expect(motion.moved?.regions).toEqual([]);
      expect(motion.moved?.testFiles).toEqual([]);
      expect(motion.moved?.[says]?.map((region) => [region.kind, region.startLine])).toContainEqual(['branch', at]);
      if (finished) return;
      // The last run ran the file of both cases, so it is asked too, and a file is told of its own regions only.
      const lastOf = async (file: string) => {
        const { moved } = await motionOfLast(decodeExecutionIndex(part.sections.index!), part.execution, [DISCOUNTS.id, other.id], root, file);
        return moved?.[says]?.map((region) => [region.kind, region.startLine]);
      };
      expect(await lastOf('src/total.ts')).toContainEqual(['branch', at]);
      expect(await lastOf('src/other.ts')).toEqual([]);
    });
  });
});
