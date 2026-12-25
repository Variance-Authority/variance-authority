import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declaration } from './tla-plan-declaration.mjs';

const SRC = 'packages/budget/src';
const HARNESS = "import { replays } from '../../../tools/tla-replay.js';\n";
const CASES = "import cases from './__fixtures__/budget.cases.json';\n";
const KEEPS = '\\* Keeps: spends-no-more.md\n';
const MODEL = `\\* Promises: budget.md\n${KEEPS}OnBudget == TRUE\n${KEEPS}claims == {}\n${KEEPS}gaps == {}\n`;
const RUN = "replays('answers', cases, () => ({}));\n";

describe('what a plan has to declare', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tla-plan-'));
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    mkdirSync(join(root, SRC), { recursive: true });
    writeFileSync(join(root, 'Budget.tla'), MODEL);
    writeFileSync(join(root, 'budget.md'), 'Keeps:\n\n- [spends no more](spends-no-more.md)\n');
    writeFileSync(join(root, 'spends-no-more.md'), '');
    writeFileSync(join(root, SRC, 'budget.tla.test.ts'), HARNESS + CASES + RUN);
    writeFileSync(join(root, SRC, 'other.tla.test.ts'), `${HARNESS}// ${CASES}const cases = './__fixtures__/budget.cases.json';`);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true });
  });

  const cases = { file: `${SRC}/__fixtures__/budget.cases.json`, count: 1 };

  function declare({ violated = ['Grounded'], contract = { cases }, replays = [`${SRC}/budget.tla.test.ts`], also = [] }: {
    violated?: string[]; contract?: object; replays?: string[]; also?: object[];
  }) {
    writeFileSync(join(root, 'plan.json'), JSON.stringify({
      model: 'Budget.tla',
      replays,
      config: [],
      checks: [
        { name: 'contract', config: [], ...contract },
        ...violated.map((law) => ({ name: `breaks ${law}`, config: [`INVARIANT ${law}`], violates: law })),
        ...also,
      ],
    }));
    return declaration('plan.json');
  }

  it.each(['Grounded', 'Accounted'])('is a wrong policy that breaks the contract at %s', (law) => {
    expect(declare({ violated: ['OnBudget', law] }).checks).toHaveLength(3);
  });

  it('is not met by a wrong policy that breaks only a law of the model\'s own', () => {
    expect(() => declare({ violated: ['OnBudget'] })).toThrow('plan.json: no wrong policy is refuted by Grounded or Accounted');
  });

  it('is a check that writes cases, without which the replays have nothing of the model to run', () => {
    expect(() => declare({ contract: {} })).toThrow('plan.json: no check writes cases');
  });

  it('is a replay for every case file', () => {
    const unread = { name: 'other world', config: [], cases: { file: `${SRC}/__fixtures__/unread.cases.json`, count: 1 } };
    expect(() => declare({ also: [unread] })).toThrow(`plan.json: no replay imports ${SRC}/__fixtures__/unread.cases.json`);
  });

  it('is a case file for every replay', () => {
    expect(() => declare({ replays: [`${SRC}/budget.tla.test.ts`, `${SRC}/other.tla.test.ts`] })).toThrow(`plan.json: ${SRC}/other.tla.test.ts imports none of the plan's case files`);
  });

  it.each(['unit.tla.test.ts', 'journey.tla.integration.test.ts'])('is a replay of the kind, such as %s', (file) => {
    writeFileSync(join(root, SRC, file), HARNESS + CASES + RUN);
    expect(declare({ replays: [`${SRC}/${file}`] }).replays).toEqual([join(root, SRC, file)]);
  });

  it('is refused for a replay that hands its cases to its own function under the harness\'s name', () => {
    const file = 'own.tla.test.ts';
    writeFileSync(join(root, SRC, file), `${HARNESS.replace('replays', 'distinct')}${CASES}const replays = () => {};\n${RUN}`);
    expect(() => declare({ replays: [`${SRC}/${file}`] })).toThrow(`plan.json: ${SRC}/own.tla.test.ts has to hand ${SRC}/__fixtures__/budget.cases.json whole to the harness`);
  });

  it.each([
    ['never hands over', ''],
    ['cuts down', RUN.replace('cases', 'cases.slice(1)')],
    ['hands over only on a condition', `if (process.env.CI) ${RUN}`],
  ])('is refused for a replay whose cases it %s', (_, run) => {
    writeFileSync(join(root, SRC, 'part.tla.test.ts'), HARNESS + CASES + run);
    expect(() => declare({ replays: [`${SRC}/part.tla.test.ts`] })).toThrow(`plan.json: ${SRC}/part.tla.test.ts has to hand ${SRC}/__fixtures__/budget.cases.json whole to the harness`);
  });

  it('is refused for a replay whose name hides its kind', () => {
    writeFileSync(join(root, SRC, 'budget.test.ts'), HARNESS + CASES);
    expect(() => declare({ replays: [`${SRC}/budget.test.ts`] })).toThrow(`plan.json: ${SRC}/budget.test.ts is not named *.tla.test.ts or *.tla.integration.test.ts`);
  });

  it.each(['tools/budget.tla.test.ts', 'packages/budget/budget.tla.integration.test.ts'])('is refused for a replay no suite collects, such as %s', (file) => {
    mkdirSync(join(root, 'tools'));
    writeFileSync(join(root, file), HARNESS + CASES + RUN);
    expect(() => declare({ replays: [file] })).toThrow(`plan.json: no test suite collects ${file}`);
  });

  it.each([
    ['compares by itself', CASES],
    ['declares a test beside the replay', `import { expect, it } from 'vitest';\n${HARNESS}${CASES}${RUN}`],
    ['takes all of the test runner', `import * as vitest from 'vitest';\n${HARNESS}${CASES}${RUN}`],
    ['takes a harness of its own, at a path that ends as the harness\'s does', HARNESS.replace('../../../', './') + CASES + RUN],
  ])('is refused for a replay that %s', (_, source) => {
    writeFileSync(join(root, SRC, 'loose.tla.test.ts'), source);
    expect(() => declare({ replays: [`${SRC}/loose.tla.test.ts`] })).toThrow(`plan.json: ${SRC}/loose.tla.test.ts has to declare its tests with tools/tla-replay.ts alone`);
  });
});
