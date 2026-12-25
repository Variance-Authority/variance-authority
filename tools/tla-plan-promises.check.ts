import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promisesOf, unlinked } from './tla-plan-declaration.mjs';

const PART = `# Budget

Keeps:

- [spends no more](promises/spends-no-more.md)
- it also [says what it left](promises/says-what-it-left.md#why), in CI only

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

describe('a law of a model that links to its promises', () => {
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

  function read({ header = '\\* Promises: ../budget.md\n', onBudget = keeps('spends-no-more'), named = keeps('says-what-it-left'), claims = keeps('spends-no-more'), gaps = keeps('says-what-it-left') }) {
    const model = join(root, 'evidence', 'Budget.tla');
    writeFileSync(model, `\\* Part: paying a bill, see budget.md.\n${header}${onBudget}\\* The bill, in full.\nOnBudget == TRUE\n${named}Named == TRUE\n${claims}claims == {}\n${gaps}gaps == {}\n`);
    return promisesOf('plan.json', model, plan);
  }

  it('links to the promises it keeps, and the export needs no link', () => {
    expect(unlinked([read({})])).toEqual([]);
  });

  it.each([['claims', 'Grounded'], ['gaps', 'Accounted']])('is refused without a link above %s, which %s of the contract judges', (name, law) => {
    expect(() => read({ [name]: '\n' })).toThrow(`plan.json: ${name}, which ${law} judges, has no "Keeps:" line above it`);
  });

  it('counts a promise that only the contract holds the model to', () => {
    expect(unlinked([read({ named: keeps('spends-no-more') })])).toEqual([]);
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
    expect(unlinked([read({ named: keeps('spends-no-more'), gaps: keeps('spends-no-more') })])).toEqual(['budget.md keeps promises/says-what-it-left.md, and no law of these plans links to it']);
  });

  it('counts the laws of every model of the part', () => {
    const one = read({ named: keeps('spends-no-more'), gaps: keeps('spends-no-more') });
    expect(unlinked([one, read({ onBudget: keeps('says-what-it-left') })])).toEqual([]);
  });

  it('is not asked for a link in a model that links to no promises', () => {
    expect(unlinked([read({ header: '', onBudget: '', named: '', claims: '', gaps: '' })])).toEqual([]);
  });

  it('is refused when it keeps a promise and the model links to no part', () => {
    expect(() => read({ header: '' })).toThrow('plan.json: a law has a "Keeps:" line, and the model has no "Promises:" line that links to its part');
  });

  it.each(['', '../gone.md', '`../budget.md`', '[budget](../budget.md)', '../budget.md.'])('is refused when there is no part at %s', (link) => {
    expect(() => read({ header: `\\* Promises: ${link}\n`, onBudget: '', named: '', claims: '', gaps: '' })).toThrow(`plan.json: there is no part at ${link}`);
  });

  it('is held to a part link with stray spaces', () => {
    expect(() => read({ header: '\\*  Promises:  ../budget.md \n', named: '\n' })).toThrow('plan.json: Named has no "Keeps:" line above it');
  });
});
