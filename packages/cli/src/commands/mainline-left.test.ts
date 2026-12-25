import { relationsOfFiles, type EdgeKind } from '@variance-authority/core/relate';
import type { SelectionReason } from '@variance-authority/sense/narrowing';
import { describe, expect, it } from 'vitest';
import { selectedBlind } from './change-reach.js';
import { leftToMainline, mayGoUnread, onlyMarkdown } from './mainline-left.js';

const TEST = 'test/total.test.ts';
const past = { recorded: 'c'.repeat(40), base: 'd'.repeat(40), own: ['src/x.ts'], there: ['src/x.ts'], added: [] };
const narrowing = { whole: [TEST], entered: [TEST], unread: [], stale: [] };

/** The tests left when the mainline moved `src/table.rs`, which `src/total.ts` leads to by `edges` and by a load nobody can read. */
const leftWith = (edges: readonly EdgeKind[], via: readonly SelectionReason[], loads: readonly string[] = []) => {
  const relations = relationsOfFiles([
    { file: 'src/x.ts' },
    { file: 'src/table.rs' },
    {
      file: 'src/total.ts',
      unknown: 'a load built at run time',
      edges: [{ to: 'src/other.ts', kind: 'import' }, ...edges.map((kind) => ({ to: 'src/table.rs', kind }))],
    },
  ]);
  const because = [{ test: TEST, via }];
  const change = { own: past.own, loads: new Set(loads), blind: selectedBlind(relations, because) };
  return leftToMainline({ ...narrowing, because }, past, change)?.tests;
};
const led: SelectionReason = { kind: 'importer', trail: ['src/table.rs', 'src/total.ts'] };

describe('the tests a checkout leaves to its mainline', () => {
  it('leaves a test whose module only declares that it reads what the mainline moved, and also imports something else', () => {
    expect(leftWith(['depends'], [led])).toEqual([TEST]);
  });

  it('keeps it when the module imports what moved too, which may name what it loads', () => {
    expect(leftWith(['depends', 'import'], [led])).toBeUndefined();
  });

  it('keeps a test that loads the checkout\'s change, and one selected for no known reason', () => {
    expect(leftWith(['depends'], [led], [TEST])).toBeUndefined();
    expect(leftWith(['depends'], [])).toBeUndefined();
  });

  it('keeps a test a moved setup file selected, and leaves one the mainline edited', () => {
    expect(leftWith([], [{ kind: 'precondition', name: 'test/setup.ts' }])).toBeUndefined();
    expect(leftWith([], [{ kind: 'precondition', name: TEST }])).toEqual([TEST]);
  });

  it('leaves nothing when the mainline\'s commits reach no test, or when no test is recorded whole and the suite runs', () => {
    const change = { own: [], loads: new Set<string>(), blind: new Set<string>() };
    const docs = { ...past, own: ['README.md'], there: ['README.md'] };

    expect(leftToMainline({ ...narrowing, entered: [] }, docs, change)).toBeUndefined();
    expect(leftToMainline({ ...narrowing, whole: [], entered: [] }, { ...docs, added: ['test/added.test.ts'] }, change)).toBeUndefined();
  });
});

describe('what a checkout changed', () => {
  it('may go unread only in a format of data, however its extension is spelled', () => {
    expect(mayGoUnread({ ...past, there: ['README.MD', 'rates.json', 'src/x.ts', 'App.vue'] })).toEqual(['README.MD', 'rates.json']);
  });

  it('is only Markdown when every file is, and is still there', () => {
    expect(onlyMarkdown({ ...past, own: ['a.md', 'b.markdown'], there: ['a.md', 'b.markdown'] })).toBe(true);
    expect(onlyMarkdown({ ...past, own: ['a.md', 'gone.md'], there: ['a.md'] })).toBe(false);
    expect(onlyMarkdown({ ...past, own: ['a.md', 'rates.json'], there: ['a.md', 'rates.json'] })).toBe(false);
  });
});
