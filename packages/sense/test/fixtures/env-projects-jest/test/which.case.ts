import { which } from '../src/which';

it('says which it is', () => {
  expect(which()).toBe(process.env['WHICH']);
});
