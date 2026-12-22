import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declaration } from './tla-plan-declaration.mjs';

describe('what a plan has to declare', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tla-plan-'));
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    writeFileSync(join(root, 'Budget.tla'), '');
    writeFileSync(join(root, 'budget.test.ts'), "import cases from './__fixtures__/budget.cases.json';");
    writeFileSync(join(root, 'other.test.ts'), "// import cases from './__fixtures__/budget.cases.json';\nconst cases = './__fixtures__/budget.cases.json';");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true });
  });

  const cases = { file: '__fixtures__/budget.cases.json', answers: ['runs'], count: 1 };

  function declare({ violated = ['Grounded'], contract = { cases }, replays = ['budget.test.ts'], also = [] }: {
    violated?: string[]; contract?: object; replays?: string[]; also?: object[];
  }) {
    writeFileSync(join(root, 'plan.json'), JSON.stringify({
      model: 'Budget.tla',
      replays: replays.map((file) => ({ file, suite: 'unit' })),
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

  it.each([undefined, [], [1]])('is which fields of a case the model decides, not %j', (answers) => {
    expect(() => declare({ contract: { cases: { ...cases, answers } } })).toThrow('plan.json/contract: cases need "answers"');
  });

  it('is a replay for every case file', () => {
    const unread = { name: 'other world', config: [], cases: { file: '__fixtures__/unread.cases.json', answers: ['runs'], count: 1 } };
    expect(() => declare({ also: [unread] })).toThrow('plan.json: no replay imports __fixtures__/unread.cases.json');
  });

  it('is a case file for every replay', () => {
    expect(() => declare({ replays: ['budget.test.ts', 'other.test.ts'] })).toThrow('plan.json: other.test.ts imports none of the plan\'s case files');
  });
});
