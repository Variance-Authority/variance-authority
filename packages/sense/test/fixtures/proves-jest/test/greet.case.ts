import { greet } from '../src/greet';

let greeted: string | undefined;

beforeEach(() => {
  greeted = undefined;
});

afterEach(() => {
  if (greeted !== undefined) expect(greeted).toBe('hello c');
});

it('checks by toBe', () => {
  expect(greet('a')).toBe('hello a');
});

it('checks by a snapshot', () => {
  expect(greet('b')).toMatchInlineSnapshot(`"hello b"`);
});

it('checks in a hook after it', () => {
  greeted = greet('c') ?? 'nothing';
});

it('checks nothing', () => {
  greet('d');
});

it.failing('is expected to fail', () => {
  expect(greet('e')).not.toBe('hello e');
});
