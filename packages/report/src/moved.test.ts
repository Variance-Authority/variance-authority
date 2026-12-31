import { describe, expect, it } from 'vitest';
import type { ElementChange } from '@variance-authority/core/attribute';
import { movedWords } from './moved.js';

const words = (...elements: ElementChange[]): readonly string[] =>
  movedWords({ component: 'Table', bands: ['geometry'], cause: true, elements }).elements;

describe('the words for the elements a component gained or lost', () => {
  it('counts equal ones on one line', () => {
    const link: ElementChange = { presence: 'added', kind: 'link', label: 'Edit' };

    expect(words(link, link, { ...link, presence: 'removed' })).toEqual([
      'link "Edit" added ×2',
      'link "Edit" removed',
    ]);
  });

  it('prints ten and says how many it left out', () => {
    const rows = Array.from({ length: 40 }, (_, index): ElementChange => ({
      presence: 'added',
      kind: 'row',
      label: `Row ${index}`,
    }));

    expect(words(...rows)).toHaveLength(11);
    expect(words(...rows).at(-1)).toBe('30 more added');
  });

  it('counts each side of what it left out', () => {
    const rows = Array.from({ length: 24 }, (_, index): ElementChange => ({
      presence: index % 2 === 0 ? 'removed' : 'added',
      kind: 'row',
      label: `Row ${index}`,
    }));

    expect(words(...rows).at(-1)).toBe('7 more removed, 7 more added');
  });

  it('cuts a paragraph to the words that identify it', () => {
    expect(words({ presence: 'removed', kind: 'p', label: 'word '.repeat(60).trim() })[0]).toMatch(
      /^p "(word ){15}word…" removed$/,
    );
  });

  it('cuts a name between the characters a reader sees', () => {
    const family = '👨‍👩‍👧';

    expect(words({ presence: 'added', kind: 'p', label: family.repeat(81) })).toEqual([
      `p "${family.repeat(79)}…" added`,
    ]);
  });

  it('says nothing for a component that gained and lost none', () => {
    expect(movedWords({ component: 'Table', bands: ['token'], cause: true }).elements).toEqual([]);
  });
});
