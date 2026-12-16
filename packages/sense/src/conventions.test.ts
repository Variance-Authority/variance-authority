import { describe, expect, it } from 'vitest';
import { parseConventions } from './conventions.js';

/** Which framework file conventions a config turns off, and what it says of a value it cannot read. */

const WHERE = 'variance.config.json';

describe('parseConventions', () => {
  it('names the conventions a config turns off, and none it leaves on', () => {
    expect(parseConventions({ next: false }, WHERE)).toEqual(['next']);
    expect(parseConventions({ next: true }, WHERE)).toEqual([]);
  });

  it.each([
    ['a list', ['next'], `${WHERE}: "conventions" must be an object, not ["next"]`],
    ['null', null, `${WHERE}: "conventions" must be an object, not null`],
    ['a convention nothing reads', { nuxt: false }, `${WHERE}: "conventions.nuxt" is not a file convention read here; the ones read are \`next\``],
    ['a value that is neither true nor false', { next: 'off' }, `${WHERE}: "conventions.next" must be true or false, not "off"`],
  ])('refuses %s, naming the file and the field', (_, value, said) => {
    expect(() => parseConventions(value, WHERE)).toThrow(said);
  });
});
