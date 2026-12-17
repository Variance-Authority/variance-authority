import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { said } from './here.js';

describe('a path said from where the reader is', () => {
  it('drops the part about whose machine it is', () => {
    expect(said(resolve(process.cwd(), 'variance.config.json'))).toBe('variance.config.json');
    expect(said(resolve(process.cwd(), 'node_modules/@variance-authority/cli/skills/variance-authority/SKILL.md'))).toBe(
      'node_modules/@variance-authority/cli/skills/variance-authority/SKILL.md',
    );
  });

  it('stays absolute for somewhere else entirely', () => {
    // A cache under a home directory, a report in a temporary directory, a
    // globally installed package. Counting `..` hops to reach one is not a path
    // anybody can act on, and being elsewhere is the thing worth saying.
    const elsewhere = resolve(tmpdir(), 'somewhere/coverage.bin');

    expect(said(elsewhere)).toBe(elsewhere);
  });

  it('is said from another directory when the reader stands there', () => {
    const base = resolve(tmpdir(), 'somewhere');

    expect(said(resolve(base, 'pkg/big.ts'), base)).toBe('pkg/big.ts');
    expect(said(resolve(process.cwd(), 'big.ts'), base)).toBe(resolve(process.cwd(), 'big.ts'));
  });

  it('leaves the working directory itself alone', () => {
    // `relative` calls it the empty string, which names nothing.
    expect(said(process.cwd())).toBe(process.cwd());
  });
});
