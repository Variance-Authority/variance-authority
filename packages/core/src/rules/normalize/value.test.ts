import { describe, expect, it } from 'vitest';
import { canonicalizeTokens, matchingParen } from './value.js';

/**
 * The one parenthesis matcher every reader of a CSS value or selector shares:
 * `url()` and `var()` here, `:is()` and its kin in the DOM specificity parser,
 * `counter()` in a generated box's `content`.
 */
describe('matchingParen', () => {
  it('skips a nested pair to the parenthesis that closes the one it opened on', () => {
    expect(matchingParen('f(a(b)c)d', 1)).toBe(7);
  });

  it('reads a parenthesis inside a double- or single-quoted string as text', () => {
    expect(matchingParen('f(")")x', 1)).toBe(5);
    expect(matchingParen("f(')')x", 1)).toBe(5);
  });

  it('reads a backslash-escaped quote inside a string as text', () => {
    expect(matchingParen('f("a\\")")x', 1)).toBe(8);
  });

  it('answers the length of the input when nothing closes it', () => {
    expect(matchingParen('f(a(b)', 1)).toBe(6);
  });
});

describe('canonicalizeTokens', () => {
  it('keeps a quoted url() payload whole, its case included, when it holds a parenthesis', () => {
    expect(canonicalizeTokens('url("A)B.PNG") no-repeat')).toBe('url("A)B.PNG") no-repeat');
  });

  it('keeps an unclosed url() as written', () => {
    expect(canonicalizeTokens('url(foo')).toBe('url(foo');
  });

  it.each(['#0055cc', '#005500', '#000055', '#000', '#0000', '#00000000', '#0e0', '#1e3'])(
    'keeps every character of the hash token %s, which is not a number and a unit',
    (hash) => {
      expect(canonicalizeTokens(hash)).toBe(hash);
      expect(canonicalizeTokens(`linear-gradient(${hash}, 0.50px)`)).toBe(`linear-gradient(${hash}, 0.5px)`);
    },
  );

  it('folds the case of a hex colour', () => {
    expect(canonicalizeTokens('#00FFaa')).toBe('#00ffaa');
  });
});
