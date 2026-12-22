import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declaration } from './tla-plan-declaration.mjs';

describe('the wrong policy a plan has to refute', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tla-plan-'));
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    writeFileSync(join(root, 'Budget.tla'), '');
    writeFileSync(join(root, 'budget.test.ts'), '');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true });
  });

  function declare(...violated: string[]) {
    writeFileSync(join(root, 'plan.json'), JSON.stringify({
      model: 'Budget.tla',
      replays: [{ file: 'budget.test.ts', suite: 'unit' }],
      config: [],
      checks: [
        { name: 'contract', config: [] },
        ...violated.map((law) => ({ name: `breaks ${law}`, config: [`INVARIANT ${law}`], violates: law })),
      ],
    }));
    return declaration('plan.json');
  }

  it.each(['Grounded', 'Accounted'])('is one that breaks the contract at %s', (law) => {
    expect(declare('OnBudget', law).checks).toHaveLength(3);
  });

  it('is not one that breaks only a law of the model\'s own', () => {
    expect(() => declare('OnBudget')).toThrow('plan.json: no wrong policy is refuted by Grounded or Accounted');
  });
});
