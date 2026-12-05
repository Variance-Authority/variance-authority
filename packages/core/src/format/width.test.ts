import { describe, expect, it } from 'vitest';
import { atWidth, realizes, widenedFrom } from './width.js';

describe('a subject read at one width', () => {
  it('spells the width into the id and the name', () => {
    const read = atWidth({ subject: { id: 'story:card' }, name: 'Card' }, 375);

    expect(read).toStrictEqual({ subject: { id: 'story:card@375' }, name: 'Card @375' });
  });

  it('gives no name to a subject that had none', () => {
    const read = atWidth({ subject: { id: 'story:card' } }, 375);

    expect(read).toStrictEqual({ subject: { id: 'story:card@375' } });
  });

  it('keeps every other field of the subject as it was', () => {
    const read = atWidth({ subject: { id: 'story:card', title: 'Card' }, name: 'Card', story: 'card' }, 375);

    expect(read).toStrictEqual({
      subject: { id: 'story:card@375', title: 'Card' },
      name: 'Card @375',
      story: 'card',
    });
  });
});

describe('the id a width id was read from', () => {
  it('is the id before the width', () => {
    expect(widenedFrom('story:card@375')).toBe('story:card');
  });

  it('is absent for an id that carries no width', () => {
    expect(widenedFrom('story:card')).toBeUndefined();
  });

  it('is absent for an id whose suffix after the @ is not digits', () => {
    expect(widenedFrom('story:card@wide')).toBeUndefined();
  });

  it('is absent for an id whose width is followed by more', () => {
    expect(widenedFrom('story:card@375-wide')).toBeUndefined();
  });

  it('keeps an @ the id holds of its own', () => {
    expect(widenedFrom('story:a@b@375')).toBe('story:a@b');
  });
});

describe('whether a visit to a planned subject realizes an id', () => {
  it('realizes the planned id itself', () => {
    expect(realizes('story:card', 'story:card')).toBe(true);
  });

  it('realizes the planned id at a width', () => {
    expect(realizes('story:card', 'story:card@375')).toBe(true);
  });

  it('never realizes a story whose id merely begins with the planned one', () => {
    expect(realizes('story:card', 'story:card-wide@375')).toBe(false);
  });

  it('never realizes the planned id with a suffix that is not a width', () => {
    expect(realizes('story:card', 'story:card@wide')).toBe(false);
  });
});
