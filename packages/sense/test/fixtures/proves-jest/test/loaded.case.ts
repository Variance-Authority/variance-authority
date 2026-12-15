import { double, two } from '../src/loaded';

it('doubles', () => {
  expect(double(3)).toBe(6);
});

it('only calls', () => {
  double(two);
});
