import { describe, expect, it } from 'vitest';
import { atWidth, realizes, widenedFrom } from './width.js';

describe('a subject read at one width', () => {
  it('spells the width into the id and the name', () => {
    const read = atWidth({ subject: { id: 'story:card' }, name: 'Card' }, 375);

    expect(read).toEqual({ subject: { id: 'story:card@375' }, name: 'Card @375' });
  });

  it('gives no name to a subject that had none', () => {
    const read = atWidth({ subject: { id: 'story:card' } }, 375);

    expect(read).toEqual({ subject: { id: 'story:card@375' } });
  });
});

describe('the id a width id was read from', () => {
  it('is the id before the width', () => {
    expect(widenedFrom('story:card@375')).toBe('story:card');
  });

  it('is absent for an id that carries no width', () => {
    expect(widenedFrom('story:card')).toBeUndefined();
  });
});

describe('whether a visit to a planned subject realizes an id', () => {
  it('realizes the planned id itself and the planned id at a width', () => {
    expect(realizes('story:card', 'story:card')).toBe(true);
    expect(realizes('story:card', 'story:card@375')).toBe(true);
  });

  it('never realizes a story whose id merely begins with the planned one', () => {
    expect(realizes('story:card', 'story:card-wide@375')).toBe(false);
  });
});
