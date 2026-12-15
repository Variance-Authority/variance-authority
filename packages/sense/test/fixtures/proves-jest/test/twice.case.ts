import { greet } from '../src/greet';

// Two tests of one name, each failed by a snapshot after its body ended.
it('says the same', () => {
  expect(greet('a')).toMatchInlineSnapshot(`"hello a"`);
});

it('says the same', () => {
  expect(greet('b')).toMatchInlineSnapshot(`"hello b"`);
});
