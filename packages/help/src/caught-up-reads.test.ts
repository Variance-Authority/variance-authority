import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishing } from './__fixtures__/published-then-written.js';
import { outlived } from './caught-up.js';
import { readWorkspace } from './read.js';
import { workspaceGeneration } from './snapshot.js';
import { search } from './tools/search.js';
import { symbol } from './tools/symbol.js';
import { uses } from './tools/uses.js';

/**
 * What an answer whose files are unchanged pays for the look: a stat of each,
 * and no second question to the source index. The index is cut at the reads
 * that cost, each still answered, so a repeated reading shows as a count: the
 * tools' own reads, and the addon's answers.
 */

const asked = vi.hoisted(() => ({ reads: 0, importers: 0, native: 0 }));

vi.mock('@variance-authority/sense/names', async (actual) => {
  const sense = await actual<typeof import('@variance-authority/sense/names')>();
  const counted = <Args extends readonly unknown[], Answer>(read: (...args: Args) => Answer) => (...args: Args): Answer => {
    asked.reads += 1;
    return read(...args);
  };
  return {
    ...sense,
    aliasesOf: counted(sense.aliasesOf),
    declaredOf: counted(sense.declaredOf),
    importersOf: (...args: Parameters<typeof sense.importersOf>) => {
      asked.importers += 1;
      return sense.importersOf(...args);
    },
    memberDeclarationsOf: counted(sense.memberDeclarationsOf),
    answerSymbol: (...args: Parameters<typeof sense.answerSymbol>) => {
      asked.native += 1;
      return sense.answerSymbol(...args);
    },
    answerUses: (...args: Parameters<typeof sense.answerUses>) => {
      asked.native += 1;
      return sense.answerUses(...args);
    },
  };
});

const fixture = publishing();
beforeEach(fixture.before);
afterEach(fixture.after);

describe('the look at an answer whose files are unchanged', () => {
  const later = (at: string | undefined): number => Date.parse(at!) + 1;

  it.each([
    [symbol, { name: 'taxOf' }],
    [uses, { name: 'taxOf' }],
    [search, { query: 'taxOf' }],
  ])('asks the source index nothing more once `$name` has answered', async (tool, input) => {
    const root = await fixture.published();
    const help = await readWorkspace(root);
    tool.run(help, input, { root });
    asked.reads = 0;
    asked.native = 0;

    expect(await outlived(tool.name, help, input, { root }, later(workspaceGeneration(help)))).toBe(false);
    expect([asked.reads, asked.native]).toEqual([0, 0]);
  });

  it.each([
    [symbol, { name: 'taxOf' }],
    [uses, { name: 'taxOf' }],
  ])('leaves `$name` nothing more to ask when it looks first, as `variance ask` does', async (tool, input) => {
    const root = await fixture.published();
    const help = await readWorkspace(root);
    await outlived(tool.name, help, input, { root }, later(workspaceGeneration(help)));
    asked.reads = 0;
    asked.native = 0;

    tool.run(help, input, { root });
    expect([asked.reads, asked.native]).toEqual([0, 0]);
  });

  it('walks who imports a published name for `docs_search` no more for the look, in either order', async () => {
    const tool = search;
    const input = { query: 'taxOf' };
    const root = await fixture.published({
      'packages/kit/package.json': JSON.stringify({ name: '@acme/kit', exports: './src/index.ts' }),
      'packages/kit/src/index.ts': "export * from './tax.js';\n",
    });
    const alone = await readWorkspace(root);
    asked.importers = 0;
    tool.run(alone, input, { root });
    const answer = asked.importers;
    expect(answer).toBeGreaterThan(0);

    const answered = await readWorkspace(root);
    asked.importers = 0;
    tool.run(answered, input, { root });
    await outlived(tool.name, answered, input, { root }, later(workspaceGeneration(answered)));
    expect(asked.importers).toBe(answer);

    const looked = await readWorkspace(root);
    asked.importers = 0;
    await outlived(tool.name, looked, input, { root }, later(workspaceGeneration(looked)));
    tool.run(looked, input, { root });
    expect(asked.importers).toBe(answer);
  });

  it.each([
    [symbol, { name: 'taxOf' }],
    [uses, { name: 'taxOf' }],
  ])('asks the addon once for `$name` and its look, in either order', async (tool, input) => {
    const root = await fixture.published();
    const answered = await readWorkspace(root);
    asked.native = 0;
    tool.run(answered, input, { root });
    await outlived(tool.name, answered, input, { root }, later(workspaceGeneration(answered)));
    expect(asked.native).toBe(1);

    const looked = await readWorkspace(root);
    asked.native = 0;
    await outlived(tool.name, looked, input, { root }, later(workspaceGeneration(looked)));
    tool.run(looked, input, { root });
    expect(asked.native).toBe(1);
  });

  it('asks the addon again for each `docs_uses` of one generation, whose recording may have changed', async () => {
    const root = await fixture.published();
    const help = await readWorkspace(root);
    const input = { name: 'taxOf' };
    asked.native = 0;
    uses.run(help, input, { root });
    await outlived(uses.name, help, input, { root }, later(workspaceGeneration(help)));
    uses.run(help, input, { root });
    await outlived(uses.name, help, input, { root }, later(workspaceGeneration(help)));
    expect(asked.native).toBe(2);
  });

  it('walks nothing more for a `docs_search` asked again, however many times it looks', async () => {
    const root = await fixture.published({
      'packages/kit/package.json': JSON.stringify({ name: '@acme/kit', exports: './src/index.ts' }),
      'packages/kit/src/index.ts': "export * from './tax.js';\n",
    });
    const help = await readWorkspace(root);
    const input = { query: 'taxOf' };
    search.run(help, input, { root });
    asked.importers = 0;

    await outlived(search.name, help, input, { root }, later(workspaceGeneration(help)));
    search.run(help, input, { root });
    await outlived(search.name, help, input, { root }, later(workspaceGeneration(help)));
    expect(asked.importers).toBe(0);
  });

  it('shares nothing with another generation of the same checkout', async () => {
    const root = await fixture.published();
    search.run(await readWorkspace(root), { query: 'taxOf' }, { root });
    asked.reads = 0;

    search.run(await readWorkspace(root), { query: 'taxOf' }, { root });
    expect(asked.reads).toBeGreaterThan(0);
  });

  it('asks the addon again for `docs_symbol` in another generation of the same checkout', async () => {
    const root = await fixture.published();
    symbol.run(await readWorkspace(root), { name: 'taxOf' }, { root });
    asked.native = 0;

    symbol.run(await readWorkspace(root), { name: 'taxOf' }, { root });
    expect(asked.native).toBe(1);
  });
});

describe('a name several files declare', () => {
  it('asks the addon once for all of them, and counts each apart', async () => {
    const root = await fixture.published({
      'packages/shop/package.json': JSON.stringify({ name: '@acme/shop' }),
      'packages/shop/src/tax.ts': 'export function taxOf(amount: number): number {\n  return amount / 4;\n}\n',
      'packages/shop/src/cart.ts': "import { taxOf } from './tax.js';\nimport { taxOf as kitTax } from '../../kit/src/tax.js';\nexport const due = taxOf(1) + kitTax(2);\n",
      'packages/till/package.json': JSON.stringify({ name: '@acme/till' }),
      'packages/till/src/tax.ts': 'export function taxOf(amount: number): number {\n  return amount / 3;\n}\n',
    });
    const help = await readWorkspace(root);
    asked.native = 0;

    const answer = symbol.run(help, { name: 'taxOf' }, { root });
    expect(asked.native).toBe(1);
    expect(answer.match(/Imported in 1 place;/gu)).toHaveLength(2);
    expect(answer).toContain('Nothing in this workspace imports it');
  });

  it('asks the addon once when one of them is exported as the default', async () => {
    const root = await fixture.published({
      'packages/shop/package.json': JSON.stringify({ name: '@acme/shop' }),
      'packages/shop/src/tax.ts': 'export function taxOf(amount: number): number {\n  return amount / 4;\n}\n',
      'packages/shop/src/cart.ts': "import taxOf from '../../till/src/tax.js';\nimport { taxOf as shopTax } from './tax.js';\nexport const due = taxOf(1) + shopTax(2);\n",
      'packages/till/package.json': JSON.stringify({ name: '@acme/till' }),
      'packages/till/src/tax.ts': 'export default function taxOf(amount: number): number {\n  return amount / 3;\n}\n',
    });
    const help = await readWorkspace(root);
    asked.native = 0;

    const answer = symbol.run(help, { name: 'taxOf' }, { root });
    expect(asked.native).toBe(1);
    expect(answer.match(/Imported in 1 place;/gu)).toHaveLength(2);
  });
});
