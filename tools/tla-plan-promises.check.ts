import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promisesOf, unlinked } from './tla-plan-declaration.mjs';

const PART = `# Budget

Keeps:

- [spends no more](promises/spends-no-more.md)
- [says what it left](promises/says-what-it-left.md), in CI only

Here:

- [listed](promises/listed.md) is what "left" means
`;
const plan = {
  config: ['INIT Init'],
  checks: [
    { name: 'budget', config: ['INVARIANTS OnBudget Named Export'] },
    { name: 'overspends', config: ['INVARIANT OnBudget'], violates: 'OnBudget' },
    { name: 'reads an old bill', config: ['INVARIANT Grounded'], violates: 'Grounded' },
  ],
};

describe('a law of a model that names its part', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tla-promises-'));
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    mkdirSync(join(root, 'promises'));
    mkdirSync(join(root, 'evidence'));
    writeFileSync(join(root, 'budget.md'), PART);
    for (const name of ['spends-no-more', 'says-what-it-left', 'listed']) writeFileSync(join(root, 'promises', `${name}.md`), '');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true });
  });

  const keeps = (...names: string[]) => names.map((name) => `\\* Keeps: ../promises/${name}.md\n`).join('');

  function read({ part = '../budget.md', onBudget = keeps('spends-no-more'), named = keeps('says-what-it-left') }) {
    const model = join(root, 'evidence', 'Budget.tla');
    writeFileSync(model, `\\* Part: ${part}\n${onBudget}\\* The bill, in full.\nOnBudget == TRUE\n${named}Named == TRUE\n`);
    return promisesOf('plan.json', model, plan);
  }

  it('links to the promises it keeps, and the contract\'s laws and the export need no link', () => {
    expect(unlinked([read({})])).toEqual([]);
  });

  it('may keep two promises', () => {
    expect(unlinked([read({ onBudget: keeps('spends-no-more', 'says-what-it-left') })])).toEqual([]);
  });

  it('is refused by name without a link', () => {
    expect(() => read({ named: '\n' })).toThrow('plan.json: Named has no "Keeps:" line above it');
  });

  it('is refused by name when the promise is missing', () => {
    expect(() => read({ named: keeps('gone') })).toThrow('plan.json: Named keeps ../promises/gone.md, and there is no such promise');
  });

  it('is refused when the promise is not one the part keeps', () => {
    expect(() => read({ named: keeps('listed') })).toThrow('plan.json: Named keeps ../promises/listed.md, and budget.md does not');
  });

  it('leaves a promise that no law links to reported and not refused', () => {
    expect(unlinked([read({ named: keeps('spends-no-more') })])).toEqual(['budget.md keeps promises/says-what-it-left.md, and no law of these plans links to it']);
  });

  it('counts the laws of every model of the part', () => {
    const one = read({ named: keeps('spends-no-more') });
    expect(unlinked([one, read({ onBudget: keeps('says-what-it-left') })])).toEqual([]);
  });

  it('is not asked for a link in a model whose part is only described', () => {
    expect(unlinked([read({ part: 'paying a bill, see budget.md.', onBudget: '', named: '' })])).toEqual([]);
  });

  it('is refused when the part file is missing', () => {
    expect(() => read({ part: '../gone.md' })).toThrow('plan.json: there is no part at ../gone.md');
  });
});
