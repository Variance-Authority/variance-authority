import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { refinement } from './tla-plan-declaration.mjs';

const plans = 'tools/tla-test-plans';

const model = [
  'Apex == INSTANCE EvidenceClaims',
  'Grounded == Apex!Grounded',
  'OnBudget == spent <= Budget',
  'RefinesEvidence == Apex!Spec',
].join('\n');
const passing = { name: 'contract', config: ['PROPERTY RefinesEvidence'] };
const refuted = { name: 'wrong belief', config: ['INVARIANT Grounded'], violates: 'Grounded' };

describe('the edge a plan has to hold', () => {
  it('accepts a mapping that a wrong policy breaks', () => {
    expect(() => refinement(model, [passing, refuted])).not.toThrow();
  });

  it.each([
    ['no mapping', model.replace(/^Apex .*\n/, ''), [passing, refuted], 'does not map its state onto the contract'],
    ['a mapping onto another module', model.replace('EvidenceClaims', 'Naturals'), [passing, refuted], 'does not map its state onto the contract'],
    ['no refinement property', model.replace(/\nRefinesEvidence .*$/, ''), [passing, refuted], 'defines no `RefinesEvidence == Apex!Spec`'],
    ['a passing policy that does not check it', model, [{ ...passing, config: ['INVARIANT Grounded'] }, refuted], 'contract: a passing policy has to check PROPERTY RefinesEvidence'],
    ['wrong policies refuted only by the model\'s own law', model, [passing, { ...refuted, violates: 'OnBudget' }], 'no wrong policy is refuted by a law of EvidenceClaims'],
  ])('refuses %s', (_case, source, checks, message) => {
    expect(() => refinement(source, checks)).toThrow(message);
  });
});

it('the pyramid has one edge for each plan', () => {
  const [, edges = ''] = /\n## The edges\n(.*?)\n## /s.exec(readFileSync('.agents/references/variance-pyramid.md', 'utf8')) ?? [];
  const listed = [...edges.matchAll(/^\| \[([\w-]+)\]\(\S+\/tla-test-plans\/\1\.json\) \|/gm)].map(([, plan]) => `${plan}.json`);
  expect(listed.sort()).toEqual(readdirSync(plans).filter((file) => file.endsWith('.json')).sort());
});
